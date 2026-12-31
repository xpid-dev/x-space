#!/usr/bin/env python3
"""Multi-GPU total-cost benchmark orchestrator & reporter for Vast.ai Blackwell GPUs.

Runs the same x-space milestone benchmark (default: Qwen4-35B-A3B-NVFP4, full M1
role pipeline) across RTX 5060 Ti 16GB, RTX 5070 Ti 16GB, RTX 5080 16GB, and
RTX 5090 32GB on distinct Vast.ai physical machines, recording full hardware
specs, Basalt VRAM/RAM placement, inference-vs-tooling wall time, and costs into
a dedicated benchmark directory (default: benchmarks/gpu-cost/<campaign>/).

Zero external dependencies (stdlib + scripts/vast-run.py + scripts/run-vast-suite.py).

Examples:
  # Dry-run candidate hosts across all 4 GPUs (3 distinct machines each) without renting
  python3 scripts/run-vast-cost-matrix.py run \\
    --campaign qwen4-35b-m1 \\
    --trials 3 \\
    --dry-run

  # Run the matrix (up to 4 instances concurrently, 1 per GPU tier)
  python3 scripts/run-vast-cost-matrix.py run \\
    --campaign qwen4-35b-m1 \\
    --trials 3 \\
    --concurrency 4 \\
    --image ghcr.io/xpid-dev/x-space-vast:v4-<short-sha>

  # Regenerate RESULTS.md, results.json, and results.csv from synced runs
  python3 scripts/run-vast-cost-matrix.py report \\
    --campaign-dir benchmarks/gpu-cost/qwen4-35b-m1
"""

from __future__ import annotations

import argparse
import concurrent.futures
import csv
import importlib.util
import json
import re
import statistics
import sys
import time
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
SCRIPTS_DIR = Path(__file__).resolve().parent
DEFAULT_BENCHMARKS_ROOT = REPO_ROOT / "benchmarks" / "gpu-cost"

DEFAULT_GPUS = "5060ti,5070ti,5080,5090"
DEFAULT_MODEL_SLUG = "qwen4-35b-a3b-nvfp4"
DEFAULT_MODEL_ID = "Qwen4-35B-A3B-NVFP4"
DEFAULT_HF_REPO = "jesdga/Qwen4-35B-A3B-Basalt"
DEFAULT_HF_FILE = "Qwen4-35B-A3B-NVFP4.basalt"
DEFAULT_REF_TOKENS = 600_000


def _load_module(name: str, path: Path) -> Any:
    spec = importlib.util.spec_from_file_location(name, path)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Unable to load module {name} from {path}")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def load_vast_mod() -> Any:
    return _load_module("vast_run", SCRIPTS_DIR / "vast-run.py")


def load_suite_mod() -> Any:
    return _load_module("run_vast_suite", SCRIPTS_DIR / "run-vast-suite.py")


_GPU_COUNT_PREFIX_RE = re.compile(r"^(\d+)[xX](.+)$")


def parse_gpu_tier(raw: str, vast_mod: Any) -> dict[str, Any]:
    """Parse a GPU tier token with optional `<N>x` prefix (e.g. `2x5060ti`, `pro4000`)."""
    token = raw.strip()
    num_gpus = 1
    match = _GPU_COUNT_PREFIX_RE.match(token)
    if match:
        num_gpus = int(match.group(1))
        token = match.group(2).strip()
        if num_gpus < 1:
            raise ValueError(f"GPU count must be >= 1 (got {raw!r})")
    norm, spec = vast_mod.resolve_gpu_spec(token)
    if num_gpus > 1:
        tier_key = f"{num_gpus}x{norm}"
        tier_slug = f"{num_gpus}x{spec['slug']}"
        tier_label = f"{num_gpus}x {spec['label']}"
    else:
        tier_key = norm
        tier_slug = spec["slug"]
        tier_label = spec["label"]
    return {
        "norm": norm,
        "numGpus": num_gpus,
        "key": tier_key,
        "slug": tier_slug,
        "label": tier_label,
        "spec": spec,
    }


def parse_gpu_list(raw: str, vast_mod: Any) -> list[tuple[str, dict[str, Any]]]:
    items: list[tuple[str, dict[str, Any]]] = []
    seen: set[str] = set()
    for part in raw.split(","):
        token = part.strip()
        if not token:
            continue
        tier = parse_gpu_tier(token, vast_mod)
        if tier["key"] not in seen:
            seen.add(tier["key"])
            merged_spec = dict(tier["spec"])
            merged_spec["numGpus"] = tier["numGpus"]
            merged_spec["tierSlug"] = tier["slug"]
            merged_spec["tierLabel"] = tier["label"]
            merged_spec["tierKey"] = tier["key"]
            items.append((tier["norm"], merged_spec))
    if not items:
        raise ValueError("At least one GPU must be specified via --gpus")
    return items


def parse_per_gpu_float_map(raw: str | None, vast_mod: Any) -> dict[str, float]:
    out: dict[str, float] = {}
    if not raw:
        return out
    for part in raw.split(","):
        part = part.strip()
        if not part:
            continue
        if "=" not in part:
            raise ValueError(f"Expected GPU=VALUE entry (got {part!r})")
        k, v = part.split("=", 1)
        tier = parse_gpu_tier(k.strip(), vast_mod)
        out[tier["key"]] = float(v.strip())
    return out


def build_matrix_manifest(
    *,
    gpus: list[tuple[str, dict[str, Any]]],
    trials: int,
    model_slug: str,
    model_id: str,
    hf_repo: str,
    hf_file: str,
    from_milestone: int,
    to_milestone: int,
    thinking: str,
    skip_roles: bool,
    min_ram_gb: float,
    disk_gb: float,
    min_pcie_bw: float | None,
    min_cpu_cores: float | None,
    max_inet_down_cost: float | None,
    max_storage_cost: float | None,
    kv: str = "int8",
    max_context: int = 262144,
    ple_io: str | None = "direct",
    timeout_seconds: int = 21600,
    idle_timeout_seconds: int = 1800,
) -> dict[str, Any]:
    """Generate a v1 Vast suite manifest with one isolated entry per (GPU, trial)."""
    basalt_engine: dict[str, Any] = {
        "kv": kv,
        "max-context": max_context,
        "vision": "dynamic",
        "reasoning-budget-tokens": 24576,
    }
    if ple_io and ple_io != "none":
        basalt_engine["ple-io"] = ple_io
    defaults: dict[str, Any] = {
        "backend": "basalt",
        "port": 8001,
        "thinking": thinking,
        "fromMilestone": from_milestone,
        "toMilestone": to_milestone,
        "timeoutSeconds": timeout_seconds,
        "idleTimeoutSeconds": idle_timeout_seconds,
        "skipRoles": skip_roles,
        "continueOnError": False,
        "keepWork": False,
        "cleanupModelCache": True,
        "startupTimeoutSeconds": 1800,
        "downloadTimeoutSeconds": 3600,
        "minRamGb": min_ram_gb,
        "minDiskGb": disk_gb,
        "basaltEngine": basalt_engine,
        "modelConfig": {
            "providerName": "basalt",
            "reasoning": True,
            "input": ["text", "image"],
            "contextWindow": max_context,
            "maxTokens": 32768,
        },
    }
    if min_pcie_bw is not None and min_pcie_bw > 0:
        defaults["minPcieBw"] = min_pcie_bw
    if min_cpu_cores is not None and min_cpu_cores > 0:
        defaults["minCpuCores"] = min_cpu_cores
    if max_inet_down_cost is not None:
        defaults["maxInetDownCost"] = max_inet_down_cost
    if max_storage_cost is not None:
        defaults["maxStorageCost"] = max_storage_cost

    # Interleave trials across GPUs (t1 across all GPUs, then t2, ...) so partial runs
    # still yield cross-GPU coverage and concurrent runs hit different GPU pools.
    runs: list[dict[str, Any]] = []
    for trial in range(1, trials + 1):
        for _, gpu_spec in gpus:
            num_gpus = int(gpu_spec.get("numGpus") or 1)
            tier_slug = str(gpu_spec.get("tierSlug") or gpu_spec["slug"])
            run_name = f"{model_slug}-{tier_slug}-t{trial}"
            entry: dict[str, Any] = {
                "name": run_name,
                "modelId": model_id,
                "hfRepo": hf_repo,
                "hfFile": hf_file,
                "gpu": gpu_spec["canonical"],
                "minGpuRamGb": gpu_spec["defaultMinGpuRamGb"],
            }
            if num_gpus > 1:
                entry["numGpus"] = num_gpus
                gpu_ids = ",".join(str(i) for i in range(num_gpus))
                entry["extraServerArgs"] = ["--gpu", gpu_ids, "--gpu-mode", "split"]
            runs.append(entry)
    return {
        "schemaVersion": 1,
        "defaults": defaults,
        "runs": runs,
    }


def scan_existing_completed_runs(runs_dir: Path) -> tuple[set[str], set[int]]:
    """Return (completed_run_prefixes, used_machine_ids) from existing completed runs in runs_dir."""
    completed_prefixes: set[str] = set()
    used_machines: set[int] = set()
    if not runs_dir.is_dir():
        return completed_prefixes, used_machines
    for meta_path in sorted(runs_dir.glob("*/meta.json")):
        try:
            meta = json.loads(meta_path.read_text(encoding="utf-8"))
        except Exception:
            continue
        if not isinstance(meta, dict):
            continue
        vast = meta.get("vast")
        if isinstance(vast, dict) and vast.get("machineId") is not None:
            try:
                used_machines.add(int(vast["machineId"]))
            except (ValueError, TypeError):
                pass
        if meta.get("completedAt"):
            # Directory name is <run_name>-<benchVersion>-<shortSha>
            bench_ver = str(meta.get("benchVersion") or "v4")
            short_sha = str(meta.get("harnessCommitShort") or "")
            suffix = f"-{bench_ver}-{short_sha}" if short_sha else ""
            dir_name = meta_path.parent.name
            if suffix and dir_name.endswith(suffix):
                completed_prefixes.add(dir_name[: -len(suffix)])
            completed_prefixes.add(dir_name)
    return completed_prefixes, used_machines


def _print_dry_run_table(rows: list[dict[str, Any]]) -> None:
    if not rows:
        print("No planned trials.")
        return
    header = (
        f"{'Trial Run':<34}  {'GPU':<12}  {'Offer':>9}  {'Mach':>7}  "
        f"{'Base$/h':>7}  {'Eff$/h':>7}  {'Dn$/GB':>6}  {'RAM':>4}  {'CPU':>5}  {'PCIe':>6}  {'Platform':<18}  {'CPU Model'}"
    )
    print(header)
    print("-" * len(header))
    for row in rows:
        o = row["selectedOffer"]
        dph_base = o.get("dph_base")
        dph_eff = row.get("effectiveDph")
        dn_cost = o.get("inet_down_cost")
        ram_gb = float(o.get("cpu_ram") or 0) / 1000.0 if o.get("cpu_ram") is not None else 0.0
        cores = o.get("cpu_cores_effective")
        pcie = o.get("pcie_bw")
        print(
            f"{row['name'][:34]:<34}  {str(o.get('gpu_name') or row['gpu'])[:12]:<12}  "
            f"{str(o.get('id') or '-'):>9}  {str(o.get('machine_id') or '-'):>7}  "
            f"{('$' + f'{float(dph_base):.3f}') if dph_base is not None else '-':>7}  "
            f"{('$' + f'{float(dph_eff):.3f}') if dph_eff is not None else '-':>7}  "
            f"{f'{float(dn_cost):.4f}' if dn_cost is not None else '-':>6}  "
            f"{ram_gb:>3.0f}G  {f'{float(cores):.0f}' if cores is not None else '-':>5}  "
            f"{f'{float(pcie):.1f}G' if pcie is not None else '-':>6}  "
            f"{str(o.get('inferred_ram_platform') or '-')[:18]:<18}  "
            f"{str(o.get('cpu_name') or '-')[:36]}"
        )


def _safe_float(val: Any) -> float | None:
    if val is None or isinstance(val, bool):
        return None
    try:
        return float(val)
    except (ValueError, TypeError):
        return None


def _fmt_num(val: float | None, fmt: str = ".2f", prefix: str = "", suffix: str = "") -> str:
    if val is None:
        return "-"
    return f"{prefix}{format(val, fmt)}{suffix}"


def _extract_trial_row(run_dir: Path, vast_mod: Any) -> dict[str, Any] | None:
    meta_path = run_dir / "meta.json"
    if not meta_path.is_file():
        return None
    try:
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
    except Exception:
        return None
    if not isinstance(meta, dict):
        return None

    eval_summary: dict[str, Any] = {}
    summary_path = run_dir / "eval" / "summary.json"
    if summary_path.is_file():
        try:
            eval_summary = json.loads(summary_path.read_text(encoding="utf-8"))
        except Exception:
            eval_summary = {}

    vast = meta.get("vast") if isinstance(meta.get("vast"), dict) else {}
    offer_hw = vast.get("offerHardware") if isinstance(vast.get("offerHardware"), dict) else {}
    pricing = vast.get("pricing") if isinstance(vast.get("pricing"), dict) else {}
    timings = vast.get("timings") if isinstance(vast.get("timings"), dict) else {}
    costs = vast.get("costs") if isinstance(vast.get("costs"), dict) else {}

    local_inf = meta.get("localInference") if isinstance(meta.get("localInference"), dict) else {}
    cont_hw = local_inf.get("hardware") if isinstance(local_inf.get("hardware"), dict) else {}
    placement = local_inf.get("basaltPlacement") if isinstance(local_inf.get("basaltPlacement"), dict) else {}
    totals = local_inf.get("basaltTotals") if isinstance(local_inf.get("basaltTotals"), dict) else {}
    phase_timings = local_inf.get("phaseTimings") if isinstance(local_inf.get("phaseTimings"), dict) else {}

    milestones = meta.get("milestones") if isinstance(meta.get("milestones"), dict) else {}
    m1 = milestones.get("m1") if isinstance(milestones.get("m1"), dict) else {}
    m1_checks = m1.get("checks") if isinstance(m1.get("checks"), dict) else {}
    m1_roles = m1.get("roles") if isinstance(m1.get("roles"), dict) else {}

    # Determine canonical GPU label (including multi-GPU count prefix when numGpus > 1)
    cont_gpus = cont_hw.get("gpus") if isinstance(cont_hw.get("gpus"), list) else []
    cont_gpu0 = cont_gpus[0] if cont_gpus and isinstance(cont_gpus[0], dict) else {}
    num_gpus = int(offer_hw.get("numGpus") or len(cont_gpus) or 1)
    raw_gpu = vast.get("requestedGpu") or offer_hw.get("gpuName")
    if not raw_gpu and cont_gpu0:
        raw_gpu = cont_gpu0.get("name")
    gpu_label = str(raw_gpu or "unknown")
    gpu_slug = "unknown"
    try:
        # Handle "NVIDIA GeForce RTX 5090" as well as "RTX_5090"
        cleaned = gpu_label.replace("NVIDIA GeForce ", "").strip()
        _, gspec = vast_mod.resolve_gpu_spec(cleaned)
        gpu_label = f"{num_gpus}x {gspec['label']}" if num_gpus > 1 else gspec["label"]
        gpu_slug = f"{num_gpus}x{gspec['slug']}" if num_gpus > 1 else gspec["slug"]
    except Exception:
        if num_gpus > 1:
            gpu_label = f"{num_gpus}x {gpu_label}"

    m1_duration_s = _safe_float(m1.get("durationSeconds"))
    if m1_duration_s is None:
        m1_duration_s = _safe_float(timings.get("m1DurationSeconds"))
    dph_base = _safe_float(pricing.get("dphBase"))
    effective_dph = _safe_float(pricing.get("effectiveDphWithDisk"))
    m1_compute_cost = _safe_float(costs.get("m1ComputeCostUsd"))
    if m1_compute_cost is None and m1_duration_s is not None and dph_base is not None:
        m1_compute_cost = round((m1_duration_s / 3600.0) * dph_base, 5)
    m1_compute_disk_cost = _safe_float(costs.get("m1ComputeAndDiskCostUsd"))
    if m1_compute_disk_cost is None and m1_duration_s is not None and effective_dph is not None:
        m1_compute_disk_cost = round((m1_duration_s / 3600.0) * effective_dph, 5)

    inf_s = _safe_float(totals.get("inferenceSeconds"))
    if inf_s is None:
        inf_s = _safe_float(timings.get("inferenceSeconds"))
    non_inf_s = _safe_float(timings.get("nonInferenceSeconds"))
    if non_inf_s is None and m1_duration_s is not None and inf_s is not None:
        non_inf_s = round(max(0.0, m1_duration_s - inf_s), 3)
    inf_share = _safe_float(timings.get("inferenceShare"))
    if inf_share is None and m1_duration_s and inf_s is not None:
        inf_share = round(min(1.0, inf_s / m1_duration_s), 4)

    m1_passed = (
        m1.get("piExitCode") == 0
        and m1_checks.get("check") == 0
        and m1_checks.get("lint") == 0
        and m1_checks.get("test") == 0
        and m1_checks.get("build") == 0
    )
    if eval_summary and "allGatesPassed" in eval_summary:
        all_gates_passed = bool(eval_summary.get("allGatesPassed"))
    else:
        all_gates_passed = m1_passed

    cpu_model = cont_hw.get("cpuModel") or offer_hw.get("cpuName")
    host_ram_gib = round(float(cont_hw["ramMiB"]) / 1024.0, 1) if cont_hw.get("ramMiB") else (
        round(float(offer_hw["cpuRamMiB"]) / 1000.0, 1) if offer_hw.get("cpuRamMiB") else None
    )
    eff_ram_gib = round(float(cont_hw["effectiveRamMiB"]) / 1024.0, 1) if cont_hw.get("effectiveRamMiB") else host_ram_gib

    inf_cost = round((inf_s / 3600.0) * dph_base, 5) if inf_s is not None and dph_base is not None else None
    tool_cost = round((non_inf_s / 3600.0) * dph_base, 5) if non_inf_s is not None and dph_base is not None else None
    written_tokens = _safe_float(totals.get("writtenTokens"))
    eff_inf_tps = round(written_tokens / inf_s, 3) if written_tokens and inf_s and inf_s > 0 else None
    inf_tokens_per_usd = round(written_tokens / inf_cost, 1) if written_tokens and inf_cost and inf_cost > 0 else None
    avg_decode_tps = _safe_float(totals.get("avgDecodeTokPerSec"))
    decode_tps_per_dph = round(avg_decode_tps / dph_base, 2) if avg_decode_tps is not None and dph_base and dph_base > 0 else None

    return {
        "runDir": run_dir.name,
        "gpu": gpu_label,
        "gpuSlug": gpu_slug,
        "numGpus": num_gpus,
        "modelId": meta.get("modelId"),
        "image": meta.get("image"),
        "harnessCommitShort": meta.get("harnessCommitShort"),
        "basaltVersion": local_inf.get("basaltVersion"),
        "completed": bool(meta.get("completedAt")),
        "m1GatesPassed": m1_passed,
        "allGatesPassed": all_gates_passed,
        "remediationRounds": m1_roles.get("remediationRoundsRun"),
        "instanceId": vast.get("instanceId"),
        "offerId": vast.get("offerId"),
        "machineId": vast.get("machineId"),
        "hostId": vast.get("hostId"),
        "geolocation": offer_hw.get("geolocation"),
        "verification": offer_hw.get("verification"),
        "cpuModel": cpu_model,
        "avx512": cont_hw.get("avx512"),
        "cpuCoresEffective": offer_hw.get("cpuCoresEffective") or cont_hw.get("effectiveCpuCount"),
        "hostRamGiB": host_ram_gib,
        "effectiveRamGiB": eff_ram_gib,
        "moboName": offer_hw.get("moboName"),
        "inferredRamPlatform": offer_hw.get("inferredRamPlatform") or vast_mod.guess_ram_platform(cpu_model, offer_hw.get("moboName")),
        "pciGen": offer_hw.get("pciGen") or cont_gpu0.get("pcieGen"),
        "gpuLanes": offer_hw.get("gpuLanes") or cont_gpu0.get("pcieWidth"),
        "pcieBwGBs": offer_hw.get("pcieBwGBs"),
        "gpuVramMiB": cont_gpu0.get("memoryMiB") or offer_hw.get("gpuRamMiB"),
        "powerLimitW": cont_gpu0.get("powerLimitW"),
        "cuda0GiB": placement.get("cuda0GiB"),
        "ramWeightsGiB": placement.get("ramGiB"),
        "ssdExpertsGiB": placement.get("ssdExpertsGiB"),
        "poolWorkers": placement.get("poolWorkers"),
        "playwrightWorkers": local_inf.get("playwrightWorkers"),
        "dphBase": dph_base,
        "effectiveDphWithDisk": effective_dph,
        "storageCostPerGbMo": _safe_float(pricing.get("storageCostPerGbMo")),
        "inetDownCostPerGb": _safe_float(pricing.get("inetDownCostPerGb")),
        "downloadSeconds": _safe_float(phase_timings.get("downloadSeconds")),
        "serverStartupSeconds": _safe_float(phase_timings.get("serverStartupSeconds")),
        "m1DurationSeconds": m1_duration_s,
        "inferenceSeconds": inf_s,
        "nonInferenceSeconds": non_inf_s,
        "inferenceShare": inf_share,
        "writtenTokens": totals.get("writtenTokens"),
        "avgPromptTokPerSec": _safe_float(totals.get("avgPromptTokPerSec")),
        "avgDecodeTokPerSec": avg_decode_tps,
        "effInfTokPerSec": eff_inf_tps,
        "infCostUsd": inf_cost,
        "toolCostUsd": tool_cost,
        "infTokensPerUsd": inf_tokens_per_usd,
        "decodeTokPerSecPerDph": decode_tps_per_dph,
        "m1ComputeCostUsd": m1_compute_cost,
        "m1ComputeAndDiskCostUsd": m1_compute_disk_cost,
        "allInWallComputeAndDiskCostUsd": _safe_float(costs.get("allInWallComputeAndDiskCostUsd")),
        "estAllInTotalCostUsd": _safe_float(costs.get("estAllInTotalCostUsd")),
    }


def _agg_mean(vals: list[float | None]) -> float | None:
    present = [v for v in vals if v is not None]
    return round(statistics.mean(present), 5) if present else None


def _agg_median(vals: list[float | None]) -> float | None:
    present = [v for v in vals if v is not None]
    return round(statistics.median(present), 5) if present else None


def _agg_minmax(vals: list[float | None]) -> tuple[float | None, float | None]:
    present = [v for v in vals if v is not None]
    if not present:
        return None, None
    return round(min(present), 5), round(max(present), 5)


def compute_pricing_rules(
    summary_rows: list[dict[str, Any]],
    *,
    ref_tokens: int = DEFAULT_REF_TOKENS,
) -> dict[str, Any]:
    """Compute effective M1 hours and pairwise break-even $/hr multiplier matrices.

    For any pair (target, reference), target is cheaper than reference iff:
        dph_target <= dph_reference * (hours_reference / hours_target)
    """
    tiers: dict[str, dict[str, Any]] = {}
    for s in summary_rows:
        slug = s.get("gpuSlug") or s.get("gpu")
        raw_s = s.get("meanM1DurationSeconds")
        raw_h = (raw_s / 3600.0) if raw_s and raw_s > 0 else None
        eff_tps = s.get("meanEffInfTokPerSec")
        non_inf_s = s.get("meanNonInferenceSeconds")
        if eff_tps and eff_tps > 0 and non_inf_s is not None:
            norm_inf_s = ref_tokens / eff_tps
            norm_h = (norm_inf_s + non_inf_s) / 3600.0
        else:
            norm_h = None
        tiers[slug] = {
            "gpu": s["gpu"],
            "gpuSlug": slug,
            "rawHours": round(raw_h, 5) if raw_h is not None else None,
            "normHours": round(norm_h, 5) if norm_h is not None else None,
            "meanNonInferenceSeconds": non_inf_s,
            "meanEffInfTokPerSec": eff_tps,
            "meanDphBase": s.get("meanDphBase"),
            "medianDphBase": s.get("medianDphBase"),
        }

    def _matrix(hours_key: str) -> dict[str, dict[str, float]]:
        mat: dict[str, dict[str, float]] = {}
        for a_slug, a_info in tiers.items():
            a_h = a_info.get(hours_key)
            if not a_h:
                continue
            mat[a_slug] = {}
            for b_slug, b_info in tiers.items():
                b_h = b_info.get(hours_key)
                if not b_h:
                    continue
                mat[a_slug][b_slug] = round(b_h / a_h, 4)
        return mat

    return {
        "refTokens": ref_tokens,
        "tiers": tiers,
        "normalized": {
            "description": "Break-even multiplier m = normHours(ref) / normHours(target); pick target over ref iff dph_target <= dph_ref * m",
            "pairwiseMultiplier": _matrix("normHours"),
        },
        "raw": {
            "description": "Break-even multiplier m = rawHours(ref) / rawHours(target); pick target over ref iff dph_target <= dph_ref * m",
            "pairwiseMultiplier": _matrix("rawHours"),
        },
    }


def _compute_tier_hours(tier: dict[str, Any], *, mode: str, ref_tokens: int) -> float | None:
    if mode == "raw":
        return _safe_float(tier.get("rawHours"))
    eff_tps = _safe_float(tier.get("meanEffInfTokPerSec"))
    non_inf_s = _safe_float(tier.get("meanNonInferenceSeconds"))
    if eff_tps and eff_tps > 0 and non_inf_s is not None:
        return (ref_tokens / eff_tps + non_inf_s) / 3600.0
    return _safe_float(tier.get("normHours"))


def generate_report(
    campaign_dir: Path,
    vast_mod: Any,
    *,
    ref_tokens: int = DEFAULT_REF_TOKENS,
) -> dict[str, Any]:
    """Generate results.json, results.csv, and RESULTS.md for a benchmark campaign."""
    runs_dir = campaign_dir / "runs"
    rows: list[dict[str, Any]] = []
    if runs_dir.is_dir():
        for run_dir in sorted(p for p in runs_dir.iterdir() if p.is_dir()):
            row = _extract_trial_row(run_dir, vast_mod)
            if row is not None:
                rows.append(row)

    gpu_order = ["rtx5060ti", "rtx5070ti", "rtx5080", "rtx5090"]
    rows.sort(
        key=lambda r: (
            gpu_order.index(r["gpuSlug"]) if r["gpuSlug"] in gpu_order else 99,
            r["runDir"],
        )
    )

    by_gpu: dict[str, list[dict[str, Any]]] = {}
    for row in rows:
        by_gpu.setdefault(row["gpu"], []).append(row)

    summary_rows: list[dict[str, Any]] = []
    ordered_gpu_labels = sorted(
        by_gpu.keys(),
        key=lambda g: (
            gpu_order.index(by_gpu[g][0]["gpuSlug"]) if by_gpu[g][0]["gpuSlug"] in gpu_order else 99,
            g,
        ),
    )
    for gpu_label in ordered_gpu_labels:
        grp = by_gpu[gpu_label]
        passed = [r for r in grp if r["allGatesPassed"]]
        metrics_grp = passed if passed else grp
        cost_min, cost_max = _agg_minmax([r["m1ComputeCostUsd"] for r in metrics_grp])
        distinct_machines = len({r["machineId"] for r in grp if r["machineId"] is not None})
        mean_dph = _agg_mean([r["dphBase"] for r in metrics_grp])
        mean_eff_tps = _agg_mean([r["effInfTokPerSec"] for r in metrics_grp])
        mean_non_inf_s = _agg_mean([r["nonInferenceSeconds"] for r in metrics_grp])
        norm_h = ((ref_tokens / mean_eff_tps) + mean_non_inf_s) / 3600.0 if mean_eff_tps and mean_non_inf_s is not None else None
        norm_cost = round(norm_h * mean_dph, 5) if norm_h is not None and mean_dph is not None else None
        summary_rows.append(
            {
                "gpu": gpu_label,
                "gpuSlug": grp[0]["gpuSlug"],
                "trialsTotal": len(grp),
                "trialsPassed": len(passed),
                "distinctMachines": distinct_machines,
                "meanDphBase": mean_dph,
                "medianDphBase": _agg_median([r["dphBase"] for r in metrics_grp]),
                "meanM1DurationSeconds": _agg_mean([r["m1DurationSeconds"] for r in metrics_grp]),
                "medianM1DurationSeconds": _agg_median([r["m1DurationSeconds"] for r in metrics_grp]),
                "meanInferenceSeconds": _agg_mean([r["inferenceSeconds"] for r in metrics_grp]),
                "meanNonInferenceSeconds": mean_non_inf_s,
                "meanInferenceShare": _agg_mean([r["inferenceShare"] for r in metrics_grp]),
                "meanWrittenTokens": _agg_mean([_safe_float(r["writtenTokens"]) for r in metrics_grp]),
                "meanRemediationRounds": _agg_mean([_safe_float(r["remediationRounds"]) for r in metrics_grp]),
                "meanDecodeTokPerSec": _agg_mean([r["avgDecodeTokPerSec"] for r in metrics_grp]),
                "meanEffInfTokPerSec": mean_eff_tps,
                "meanInfCostUsd": _agg_mean([r["infCostUsd"] for r in metrics_grp]),
                "meanToolCostUsd": _agg_mean([r["toolCostUsd"] for r in metrics_grp]),
                "meanInfTokensPerUsd": _agg_mean([r["infTokensPerUsd"] for r in metrics_grp]),
                "meanDecodeTokPerSecPerDph": _agg_mean([r["decodeTokPerSecPerDph"] for r in metrics_grp]),
                "normRefTokens": ref_tokens,
                "normM1DurationSeconds": round(norm_h * 3600.0, 2) if norm_h is not None else None,
                "normM1ComputeCostUsd": norm_cost,
                "meanM1ComputeCostUsd": _agg_mean([r["m1ComputeCostUsd"] for r in metrics_grp]),
                "medianM1ComputeCostUsd": _agg_median([r["m1ComputeCostUsd"] for r in metrics_grp]),
                "minM1ComputeCostUsd": cost_min,
                "maxM1ComputeCostUsd": cost_max,
                "meanM1ComputeAndDiskCostUsd": _agg_mean([r["m1ComputeAndDiskCostUsd"] for r in metrics_grp]),
                "meanEstAllInTotalCostUsd": _agg_mean([r["estAllInTotalCostUsd"] for r in metrics_grp]),
            }
        )

    pricing_model = compute_pricing_rules(summary_rows, ref_tokens=ref_tokens)

    payload = {
        "schemaVersion": 2,
        "campaign": campaign_dir.name,
        "generatedAt": vast_mod.utc_now(),
        "totalTrials": len(rows),
        "pricingModel": pricing_model,
        "summaryByGpu": summary_rows,
        "trials": rows,
    }

    campaign_dir.mkdir(parents=True, exist_ok=True)
    (campaign_dir / "results.json").write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")

    # Write results.csv
    csv_fields = [
        "runDir", "gpu", "modelId", "basaltVersion", "harnessCommitShort",
        "allGatesPassed", "m1GatesPassed", "remediationRounds",
        "machineId", "hostId", "geolocation", "verification",
        "cpuModel", "avx512", "cpuCoresEffective", "hostRamGiB", "effectiveRamGiB",
        "inferredRamPlatform", "pciGen", "gpuLanes", "pcieBwGBs",
        "cuda0GiB", "ramWeightsGiB", "ssdExpertsGiB", "poolWorkers", "playwrightWorkers",
        "dphBase", "effectiveDphWithDisk", "storageCostPerGbMo", "inetDownCostPerGb",
        "downloadSeconds", "serverStartupSeconds",
        "m1DurationSeconds", "inferenceSeconds", "nonInferenceSeconds", "inferenceShare",
        "writtenTokens", "avgPromptTokPerSec", "avgDecodeTokPerSec", "effInfTokPerSec",
        "infCostUsd", "toolCostUsd", "infTokensPerUsd", "decodeTokPerSecPerDph",
        "m1ComputeCostUsd", "m1ComputeAndDiskCostUsd", "allInWallComputeAndDiskCostUsd", "estAllInTotalCostUsd",
    ]
    with (campaign_dir / "results.csv").open("w", encoding="utf-8", newline="") as fh:
        writer = csv.DictWriter(fh, fieldnames=csv_fields, extrasaction="ignore")
        writer.writeheader()
        for row in rows:
            writer.writerow(row)

    # Write RESULTS.md
    lines: list[str] = [
        f"# GPU Cost Benchmark: `{campaign_dir.name}`",
        "",
        f"Generated: `{payload['generatedAt']}` | Trials recorded: `{len(rows)}`",
        "",
        "> **Primary cost metric (`M1 Compute $`):** `(m1_duration_seconds / 3600) * dph_base` — isolates steady-state GPU compute cost during Milestone 1 (full role pipeline: RFC, build, review, QA, Playwright, remediation), excluding one-time fixed network ingress and disk storage that amortize over full 8-milestone runs. Compute+Disk and All-In reference costs are also recorded below.",
        "",
        "## Summary by GPU Tier",
        "",
        "| GPU | Passed / Total | Machines | Mean $/hr (base) | Mean M1 (min) | Inf / Tooling | Mean Decode tok/s | **Mean M1 Cost ($)** | Median M1 Cost ($) | Range ($) | M1 + Disk ($) |",
        "| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |",
    ]
    for s in summary_rows:
        m1_min = s["meanM1DurationSeconds"] / 60.0 if s["meanM1DurationSeconds"] is not None else None
        if s["meanInferenceShare"] is not None:
            inf_pct = s["meanInferenceShare"] * 100.0
            split_str = f"{inf_pct:.0f}% / {max(0.0, 100.0 - inf_pct):.0f}%"
        else:
            split_str = "-"
        if s["minM1ComputeCostUsd"] is not None and s["maxM1ComputeCostUsd"] is not None:
            rng_str = f"${s['minM1ComputeCostUsd']:.3f}–${s['maxM1ComputeCostUsd']:.3f}"
        else:
            rng_str = "-"
        lines.append(
            f"| **{s['gpu']}** | {s['trialsPassed']}/{s['trialsTotal']} | {s['distinctMachines']} | "
            f"{_fmt_num(s['meanDphBase'], '.3f', '$')} | {_fmt_num(m1_min, '.1f')} | {split_str} | "
            f"{_fmt_num(s['meanDecodeTokPerSec'], '.1f')} | **{_fmt_num(s['meanM1ComputeCostUsd'], '.3f', '$')}** | "
            f"{_fmt_num(s['medianM1ComputeCostUsd'], '.3f', '$')} | {rng_str} | "
            f"{_fmt_num(s['meanM1ComputeAndDiskCostUsd'], '.3f', '$')} |"
        )

    lines.extend(
        [
            "",
            f"## Cost Decomposition & Token-Normalized Efficiency (`{ref_tokens:,}` output tokens)",
            "",
            "> Normalizing to a fixed output token budget separates GPU cost-efficiency from stochastic LLM remediation-round variance (`writtenTokens`). `Norm M1 min = (ref_tokens / eff_inf_tps + mean_tooling_s) / 60`.",
            "",
            "| GPU | Inf $ | Tool $ | Mean Tokens | Mean Rem | Eff Inf t/s | Decode t/s per $/hr | Inf M tok/$ | Norm M1 (min) | **Norm M1 $** |",
            "| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |",
        ]
    )
    for s in summary_rows:
        norm_min = s["normM1DurationSeconds"] / 60.0 if s.get("normM1DurationSeconds") is not None else None
        mtok_per_usd = s["meanInfTokensPerUsd"] / 1_000_000.0 if s.get("meanInfTokensPerUsd") is not None else None
        wtok_k = s["meanWrittenTokens"] / 1000.0 if s.get("meanWrittenTokens") is not None else None
        lines.append(
            f"| **{s['gpu']}** | {_fmt_num(s.get('meanInfCostUsd'), '.3f', '$')} | "
            f"{_fmt_num(s.get('meanToolCostUsd'), '.3f', '$')} | "
            f"{_fmt_num(wtok_k, '.0f', suffix='k')} | "
            f"{_fmt_num(s.get('meanRemediationRounds'), '.2f')} | "
            f"{_fmt_num(s.get('meanEffInfTokPerSec'), '.1f')} | "
            f"{_fmt_num(s.get('meanDecodeTokPerSecPerDph'), '.0f')} | "
            f"{_fmt_num(mtok_per_usd, '.2f', suffix='M')} | "
            f"{_fmt_num(norm_min, '.1f')} | "
            f"**{_fmt_num(s.get('normM1ComputeCostUsd'), '.3f', '$')}** |"
        )

    norm_mat = pricing_model["normalized"]["pairwiseMultiplier"]
    if norm_mat:
        tier_slugs = [s["gpuSlug"] for s in summary_rows if s["gpuSlug"] in norm_mat]
        slug_to_label = {s["gpuSlug"]: s["gpu"] for s in summary_rows}
        header_cols = " | ".join(f"vs {slug_to_label[c]}" for c in tier_slugs)
        sep_cols = " | ".join(":---:" for _ in tier_slugs)
        lines.extend(
            [
                "",
                "## Break-Even $/hr Multipliers (Normalized M1 Time)",
                "",
                "> Pick the **row** GPU over the **column** GPU when `dph_row <= dph_col * multiplier`.",
                "> Example: run `python3 scripts/run-vast-cost-matrix.py advise --campaign " + campaign_dir.name + " --live` to evaluate live Vast.ai prices.",
                "",
                f"| Target GPU | {header_cols} |",
                f"| :--- | {sep_cols} |",
            ]
        )
        for r_slug in tier_slugs:
            vals = " | ".join(f"{norm_mat[r_slug].get(c_slug, 0.0):.2f}×" for c_slug in tier_slugs)
            lines.append(f"| **{slug_to_label[r_slug]}** | {vals} |")

    lines.extend(
        [
            "",
            "## Per-Trial Hardware & Cost Breakdown",
            "",
            "| Run | GPU | Machine | CPU (AVX-512) | Eff RAM / Platform | PCIe | Basalt VRAM/RAM | $/hr Base | M1 (min) | Inf / Tool (min) | Decode t/s | Gates (Rem) | **M1 Cost ($)** |",
            "| :--- | :--- | :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |",
        ]
    )
    for r in rows:
        avx = "AVX-512" if r["avx512"] is True else ("AVX2" if r["avx512"] is False else "?")
        cpu_str = f"{str(r['cpuModel'] or '-')[:28]} ({avx})"
        ram_str = f"{_fmt_num(r['effectiveRamGiB'], '.0f', suffix='G')} / {r['inferredRamPlatform'] or '-'}"
        if r["pciGen"] is not None and r["gpuLanes"] is not None:
            pcie_str = f"G{int(float(r['pciGen']))}x{int(r['gpuLanes'])}"
            if r["pcieBwGBs"] is not None:
                pcie_str += f" ({r['pcieBwGBs']:.1f}G/s)"
        elif r["pcieBwGBs"] is not None:
            pcie_str = f"{r['pcieBwGBs']:.1f}G/s"
        else:
            pcie_str = "-"
        if r["cuda0GiB"] is not None:
            place_str = f"{r['cuda0GiB']:.1f}G / {_fmt_num(r['ramWeightsGiB'], '.1f', suffix='G')}"
            if r["ssdExpertsGiB"]:
                place_str += f" (SSD:{r['ssdExpertsGiB']:.1f}G)"
        else:
            place_str = "-"
        m1_min = r["m1DurationSeconds"] / 60.0 if r["m1DurationSeconds"] is not None else None
        if r["inferenceSeconds"] is not None and r["nonInferenceSeconds"] is not None:
            it_str = f"{r['inferenceSeconds']/60.0:.1f} / {r['nonInferenceSeconds']/60.0:.1f}"
        else:
            it_str = "-"
        gate_str = f"{'PASS' if r['allGatesPassed'] else 'FAIL'} ({r['remediationRounds'] if r['remediationRounds'] is not None else '-'})"
        lines.append(
            f"| `{r['runDir']}` | {r['gpu']} | {r['machineId'] or '-'} | {cpu_str} | {ram_str} | "
            f"{pcie_str} | {place_str} | {_fmt_num(r['dphBase'], '.3f', '$')} | {_fmt_num(m1_min, '.1f')} | "
            f"{it_str} | {_fmt_num(r['avgDecodeTokPerSec'], '.1f')} | {gate_str} | "
            f"**{_fmt_num(r['m1ComputeCostUsd'], '.3f', '$')}** |"
        )

    lines.append("")
    (campaign_dir / "RESULTS.md").write_text("\n".join(lines), encoding="utf-8")
    return payload


def cmd_run(args: argparse.Namespace) -> int:
    vast_mod = load_vast_mod()
    suite_mod = load_suite_mod()

    gpus = parse_gpu_list(args.gpus, vast_mod)
    max_dph_by_gpu = parse_per_gpu_float_map(args.max_dph_by_gpu, vast_mod)
    if args.trials < 1:
        print(f"Error: --trials must be >= 1 (got {args.trials})", file=sys.stderr)
        return 2

    campaign_dir = (
        Path(args.campaign_dir).resolve()
        if args.campaign_dir
        else (DEFAULT_BENCHMARKS_ROOT / args.campaign).resolve()
    )
    runs_dir = campaign_dir / "runs"
    campaign_dir.mkdir(parents=True, exist_ok=True)
    runs_dir.mkdir(parents=True, exist_ok=True)

    manifest = build_matrix_manifest(
        gpus=gpus,
        trials=args.trials,
        model_slug=args.model_slug,
        model_id=args.model_id,
        hf_repo=args.hf_repo,
        hf_file=args.hf_file,
        from_milestone=args.from_milestone,
        to_milestone=args.to_milestone,
        thinking=args.thinking,
        skip_roles=args.skip_roles,
        min_ram_gb=args.min_ram,
        disk_gb=args.disk,
        min_pcie_bw=args.min_pcie_bw if args.min_pcie_bw and args.min_pcie_bw > 0 else None,
        min_cpu_cores=args.min_cpu_cores if args.min_cpu_cores and args.min_cpu_cores > 0 else None,
        max_inet_down_cost=args.max_inet_down_cost,
        max_storage_cost=args.max_storage_cost,
        kv=args.kv,
        max_context=args.max_context,
        ple_io=args.ple_io,
        timeout_seconds=args.timeout_seconds,
        idle_timeout_seconds=args.idle_timeout_seconds,
    )
    manifest_path = campaign_dir / "matrix-suite.json"
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

    _, all_specs = suite_mod.load_and_validate_suite(manifest_path)

    completed_prefixes, prev_machines = scan_existing_completed_runs(runs_dir)
    if args.resume and completed_prefixes:
        specs = [s for s in all_specs if s["name"] not in completed_prefixes]
        skipped = len(all_specs) - len(specs)
        if skipped:
            print(f"[matrix] Resuming campaign {campaign_dir.name}: skipping {skipped} completed trial(s).", flush=True)
    else:
        specs = list(all_specs)

    if not specs:
        print(f"[matrix] All {len(all_specs)} trials already completed in {campaign_dir}.")
        generate_report(campaign_dir, vast_mod)
        return 0

    image = args.image or vast_mod.default_image()
    ssh_key = args.ssh_key or vast_mod.default_ssh_key()
    hf_token, hf_token_source = vast_mod.load_hf_token(args.hf_token_file)
    api_key = vast_mod.load_api_key(args.api_key_file)
    client = vast_mod.VastClient(api_key, args.api_base)

    allocator = vast_mod.OfferAllocator(avoid_reused_machines=True)
    for mid in prev_machines:
        allocator.used_machine_ids.add(mid)
    for mid in vast_mod.parse_id_set(args.exclude_machine):
        allocator.used_machine_ids.add(mid)

    def make_run_args(spec: dict[str, Any]) -> argparse.Namespace:
        gpu_norm, _ = vast_mod.resolve_gpu_spec(spec["gpu"])
        num_gpus = int(spec.get("numGpus") or 1)
        tier_key = f"{num_gpus}x{gpu_norm}" if num_gpus > 1 else gpu_norm
        dph_cap = max_dph_by_gpu.get(tier_key, max_dph_by_gpu.get(gpu_norm, args.max_dph))
        return argparse.Namespace(
            gpu=spec["gpu"],
            num_gpus=num_gpus,
            min_gpus=None,
            min_gpu_ram=spec.get("minGpuRamGb"),
            min_vram=None,
            min_ram=args.min_ram,
            max_dph=dph_cap,
            disk=args.disk,
            min_cuda=args.min_cuda,
            min_driver=args.min_driver,
            min_inet_down=args.min_inet_down,
            min_reliability=args.min_reliability,
            min_pcie_bw=args.min_pcie_bw if args.min_pcie_bw and args.min_pcie_bw > 0 else None,
            min_cpu_cores=args.min_cpu_cores if args.min_cpu_cores and args.min_cpu_cores > 0 else None,
            max_inet_down_cost=args.max_inet_down_cost,
            max_storage_cost=args.max_storage_cost,
            exclude_country=args.exclude_country,
            exclude_machine=args.exclude_machine,
            exclude_host=args.exclude_host,
            unverified=args.unverified,
            limit=args.limit,
            offer_id=None,
            max_provision_attempts=args.max_provision_attempts,
            boot_timeout=args.boot_timeout,
            poll_interval=args.poll_interval,
            ssh_grace_seconds=args.ssh_grace_seconds,
            max_hours=args.max_hours,
            resume=args.resume,
            stop_on_error=False,
            keep_instance=args.keep_instance,
            keep_on_error=args.keep_on_error,
            distinct_machines=True,
        )

    if args.dry_run:
        planned: list[dict[str, Any]] = []
        missing: list[str] = []
        for spec in specs:
            r_args = make_run_args(spec)
            min_ram_gb, disk_gb = vast_mod.effective_host_requirements(r_args, spec)
            search_kwargs = vast_mod._search_kwargs_for_requirements(
                r_args, min_ram_gb=min_ram_gb, disk_gb=disk_gb, spec=spec
            )
            offer = allocator.acquire(
                client,
                search_kwargs,
                prefer_distinct_machines=True,
                prefer_distinct_hosts=True,
            )
            if offer is None:
                missing.append(f"{spec['name']} ({spec['gpu']})")
                continue
            planned.append(
                {
                    "name": spec["name"],
                    "gpu": spec["gpu"],
                    "minRamGb": min_ram_gb,
                    "diskGb": disk_gb,
                    "effectiveDph": vast_mod.offer_effective_dph(offer, disk_gb),
                    "selectedOffer": {
                        "id": offer.get("id"),
                        "machine_id": offer.get("machine_id"),
                        "host_id": offer.get("host_id"),
                        "gpu_name": offer.get("gpu_name"),
                        "gpu_ram": offer.get("gpu_ram"),
                        "cpu_name": offer.get("cpu_name"),
                        "cpu_cores_effective": offer.get("cpu_cores_effective"),
                        "cpu_ram": offer.get("cpu_ram"),
                        "mobo_name": offer.get("mobo_name"),
                        "inferred_ram_platform": vast_mod.guess_ram_platform(
                            offer.get("cpu_name"), offer.get("mobo_name")
                        ),
                        "pci_gen": offer.get("pci_gen"),
                        "gpu_lanes": offer.get("gpu_lanes"),
                        "pcie_bw": offer.get("pcie_bw"),
                        "driver_version": offer.get("driver_version"),
                        "cuda_max_good": offer.get("cuda_max_good"),
                        "dph_base": offer.get("dph_base"),
                        "dph_total": offer.get("dph_total"),
                        "storage_cost": offer.get("storage_cost"),
                        "inet_down_cost": offer.get("inet_down_cost"),
                        "geolocation": offer.get("geolocation"),
                        "verification": offer.get("verification"),
                    },
                }
            )
        if args.json:
            print(
                json.dumps(
                    {
                        "dryRun": True,
                        "campaign": campaign_dir.name,
                        "campaignDir": str(campaign_dir),
                        "image": image,
                        "hfTokenSource": hf_token_source,
                        "planned": planned,
                        "unmatched": missing,
                    },
                    indent=2,
                )
            )
        else:
            print(f"Dry-run campaign: {campaign_dir.name} | image: {image} | trials planned: {len(planned)}/{len(specs)}")
            _print_dry_run_table(planned)
            if missing:
                print(f"\nWARNING: Could not find distinct matching hosts for: {', '.join(missing)}", file=sys.stderr)
        return 0 if not missing else 1

    vast_mod._install_signal_handlers()
    concurrency = max(1, min(int(args.concurrency), len(specs)))
    ts = int(time.time())
    results_by_name: dict[str, dict[str, Any]] = {}

    def _run_one(spec: dict[str, Any]) -> dict[str, Any]:
        r_args = make_run_args(spec)
        single_text = json.dumps(suite_mod.build_single_run_manifest(manifest, spec["name"]), indent=2) + "\n"
        label = f"cost-{spec['name']}-{ts}"
        return vast_mod.run_single_model_on_vast(
            args=r_args,
            client=client,
            allocator=allocator,
            spec=spec,
            single_manifest_text=single_text,
            label=label,
            image=image,
            suite_path=manifest_path,
            output_dir=runs_dir,
            ssh_key=ssh_key,
            hf_token=hf_token,
            prefer_distinct_hosts=True,
        )

    if concurrency == 1:
        for spec in specs:
            results_by_name[spec["name"]] = _run_one(spec)
            if vast_mod._SHUTDOWN_EVENT.is_set() or vast_mod._SHUTDOWN_SIGNAL is not None:
                break
    else:
        print(f"[matrix] Running {len(specs)} trial(s) across distinct machines (concurrency={concurrency}).", flush=True)
        with concurrent.futures.ThreadPoolExecutor(max_workers=concurrency) as executor:
            pending = {executor.submit(_run_one, spec): spec["name"] for spec in specs}
            while pending:
                done, _ = concurrent.futures.wait(pending.keys(), timeout=1.0)
                for fut in done:
                    name = pending.pop(fut)
                    try:
                        results_by_name[name] = fut.result()
                    except Exception as exc:
                        results_by_name[name] = {"name": name, "state": "failed", "error": str(exc)}

    ordered_results = [results_by_name.get(s["name"], {"name": s["name"], "state": "skipped"}) for s in specs]
    vast_mod._print_run_summary(ordered_results)

    report = generate_report(campaign_dir, vast_mod)
    print(f"\n[matrix] Wrote report to {campaign_dir / 'RESULTS.md'} ({report['totalTrials']} trial(s)).", flush=True)

    if vast_mod._SHUTDOWN_EVENT.is_set() or vast_mod._SHUTDOWN_SIGNAL is not None:
        return 130
    return 0 if all(r.get("state") == "completed" for r in ordered_results) else 1


def cmd_report(args: argparse.Namespace) -> int:
    vast_mod = load_vast_mod()
    campaign_dir = (
        Path(args.campaign_dir).resolve()
        if args.campaign_dir
        else (DEFAULT_BENCHMARKS_ROOT / args.campaign).resolve()
    )
    report = generate_report(campaign_dir, vast_mod, ref_tokens=int(args.ref_tokens))
    print(f"Generated {campaign_dir / 'RESULTS.md'} ({report['totalTrials']} trial(s)).")
    print((campaign_dir / "RESULTS.md").read_text(encoding="utf-8"))
    return 0


def _evaluate_gpu_prices(
    pricing_model: dict[str, Any],
    prices_by_slug: dict[str, float],
    *,
    mode: str,
    ref_tokens: int,
    anchor_slug: str | None = None,
) -> dict[str, Any]:
    """Score candidate $/hr prices per GPU tier and derive break-even thresholds."""
    tiers = pricing_model.get("tiers") or {}
    rows: list[dict[str, Any]] = []
    for slug, info in tiers.items():
        if slug not in prices_by_slug:
            continue
        hours = _compute_tier_hours(info, mode=mode, ref_tokens=ref_tokens)
        if not hours or hours <= 0:
            continue
        dph = float(prices_by_slug[slug])
        est_cost = dph * hours
        rows.append(
            {
                "gpuSlug": slug,
                "gpu": info["gpu"],
                "dph": round(dph, 5),
                "estHours": round(hours, 5),
                "estMinutes": round(hours * 60.0, 1),
                "estM1CostUsd": round(est_cost, 5),
            }
        )
    rows.sort(key=lambda r: (r["estM1CostUsd"], r["estHours"]))

    # Choose anchor: explicit --anchor, otherwise the slowest (cheapest-tier) GPU present
    anchor_row = None
    if anchor_slug:
        anchor_row = next((r for r in rows if r["gpuSlug"] == anchor_slug), None)
    if anchor_row is None and rows:
        anchor_row = max(rows, key=lambda r: r["estHours"])

    thresholds: list[dict[str, Any]] = []
    if anchor_row is not None:
        for r in sorted(rows, key=lambda x: x["estHours"]):
            max_dph = anchor_row["estM1CostUsd"] / r["estHours"]
            multiplier = anchor_row["estHours"] / r["estHours"]
            thresholds.append(
                {
                    "gpuSlug": r["gpuSlug"],
                    "gpu": r["gpu"],
                    "multiplierVsAnchor": round(multiplier, 4),
                    "maxDphToBeatAnchor": round(max_dph, 4),
                    "currentDph": r["dph"],
                    "estM1CostUsd": r["estM1CostUsd"],
                    "beatsAnchor": r["gpuSlug"] != anchor_row["gpuSlug"] and r["dph"] <= max_dph,
                }
            )

    return {
        "mode": mode,
        "refTokens": ref_tokens,
        "anchor": anchor_row,
        "ranked": rows,
        "best": rows[0] if rows else None,
        "thresholds": thresholds,
    }


def cmd_advise(args: argparse.Namespace) -> int:
    vast_mod = load_vast_mod()
    campaign_dir = (
        Path(args.campaign_dir).resolve()
        if args.campaign_dir
        else (DEFAULT_BENCHMARKS_ROOT / args.campaign).resolve()
    )
    results_path = campaign_dir / "results.json"
    if not results_path.is_file():
        raise FileNotFoundError(f"Missing {results_path}; run 'report' first.")
    data = json.loads(results_path.read_text(encoding="utf-8"))
    ref_tokens = int(args.ref_tokens)
    pricing_model = data.get("pricingModel")
    if not pricing_model or int(pricing_model.get("refTokens") or 0) != ref_tokens:
        pricing_model = compute_pricing_rules(data.get("summaryByGpu") or [], ref_tokens=ref_tokens)

    tiers = pricing_model.get("tiers") or {}
    slug_by_key: dict[str, str] = {}
    for slug in tiers:
        try:
            tier = parse_gpu_tier(slug.replace("xrtx", "x").replace("rtx", ""), vast_mod)
            slug_by_key[tier["key"]] = slug
        except Exception:
            slug_by_key[slug] = slug

    def _tier_to_slug(token: str) -> str:
        tier = parse_gpu_tier(token, vast_mod)
        return slug_by_key.get(tier["key"], tier["slug"])

    prices_by_slug: dict[str, float] = {}
    live_best_offers: dict[str, dict[str, Any]] = {}
    live_ranked_offers: list[dict[str, Any]] = []

    if args.prices:
        raw_map = parse_per_gpu_float_map(args.prices, vast_mod)
        for key, val in raw_map.items():
            prices_by_slug[slug_by_key.get(key, key.lower())] = val
    elif not args.live:
        # Default to observed median $/hr from benchmark results
        for slug, info in tiers.items():
            p = info.get("medianDphBase") if info.get("medianDphBase") is not None else info.get("meanDphBase")
            if p is not None:
                prices_by_slug[slug] = float(p)

    if args.live:
        api_key = vast_mod.load_api_key(args.api_key_file)
        client = vast_mod.VastClient(api_key, args.api_base)
        exclude_countries = {c.strip().upper() for c in (args.exclude_country or "").split(",") if c.strip()}
        for slug, info in tiers.items():
            try:
                tier = parse_gpu_tier(slug.replace("xrtx", "x").replace("rtx", ""), vast_mod)
                gspec = tier["spec"]
                num_gpus = tier["numGpus"]
            except Exception:
                continue
            offers = client.search_offers(
                gpu=gspec["queryNames"][0],
                num_gpus=num_gpus,
                min_gpu_ram_gb=gspec.get("defaultMinGpuRamGb"),
                min_ram_gb=args.min_ram,
                disk_gb=args.disk,
                min_cuda=args.min_cuda,
                min_driver=args.min_driver,
                min_inet_down=args.min_inet_down,
                min_reliability=args.min_reliability,
                min_pcie_bw=args.min_pcie_bw if args.min_pcie_bw and args.min_pcie_bw > 0 else None,
                min_cpu_cores=args.min_cpu_cores if args.min_cpu_cores and args.min_cpu_cores > 0 else None,
                max_inet_down_cost=args.max_inet_down_cost,
                exclude_countries=exclude_countries,
                verified_only=not args.unverified,
                limit=args.limit,
            )
            hours = _compute_tier_hours(info, mode=args.mode, ref_tokens=ref_tokens)
            if not hours:
                continue
            scored_for_gpu: list[dict[str, Any]] = []
            for o in offers:
                dph = (
                    vast_mod.offer_effective_dph(o, args.disk)
                    if args.include_disk
                    else _safe_float(o.get("dph_base"))
                )
                if dph is None or dph <= 0:
                    continue
                entry = {
                    "gpuSlug": slug,
                    "gpu": info["gpu"],
                    "offerId": o.get("id"),
                    "machineId": o.get("machine_id"),
                    "dph": round(dph, 4),
                    "dphBase": _safe_float(o.get("dph_base")),
                    "inetDownCost": _safe_float(o.get("inet_down_cost")),
                    "cpuName": o.get("cpu_name"),
                    "cpuCores": o.get("cpu_cores_effective"),
                    "ramGiB": round((o.get("cpu_ram") or 0) / 1024.0, 0),
                    "pcieBwGBs": _safe_float(o.get("pcie_bw")),
                    "ramPlatform": vast_mod.guess_ram_platform(o.get("cpu_name"), o.get("mobo_name")),
                    "estMinutes": round(hours * 60.0, 1),
                    "estM1CostUsd": round(dph * hours, 4),
                }
                scored_for_gpu.append(entry)
                live_ranked_offers.append(entry)
            if scored_for_gpu:
                scored_for_gpu.sort(key=lambda x: x["dph"])
                best_o = scored_for_gpu[0]
                live_best_offers[slug] = best_o
                prices_by_slug[slug] = best_o["dph"]
        live_ranked_offers.sort(key=lambda x: (x["estM1CostUsd"], x["estMinutes"]))

    anchor_slug = _tier_to_slug(args.anchor) if args.anchor else None
    evaluation = _evaluate_gpu_prices(
        pricing_model,
        prices_by_slug,
        mode=args.mode,
        ref_tokens=ref_tokens,
        anchor_slug=anchor_slug,
    )
    out = {
        "campaign": campaign_dir.name,
        "source": "live" if args.live else ("prices" if args.prices else "benchmark_median"),
        "includeDisk": bool(args.include_disk),
        **evaluation,
        "liveTopOffers": live_ranked_offers[:10] if args.live else [],
    }
    if args.json:
        print(json.dumps(out, indent=2))
        return 0

    mode_label = f"{args.mode} ({ref_tokens:,} tok)" if args.mode == "normalized" else "raw mean M1 time"
    print(f"GPU Cost Advisor | campaign: {campaign_dir.name} | mode: {mode_label} | source: {out['source']}")
    if not evaluation["ranked"]:
        print("No matching GPU pricing data available.")
        return 1

    print("\nRanked Estimate (cheapest predicted M1 first):")
    print(f"{'GPU':<18} {'$/hr':>7} {'Est M1':>9} {'Est M1 $':>10} {'Max $/hr vs anchor':>20}")
    print("-" * 70)
    thresh_by_slug = {t["gpuSlug"]: t for t in evaluation["thresholds"]}
    for r in evaluation["ranked"]:
        t = thresh_by_slug.get(r["gpuSlug"], {})
        max_str = f"${t['maxDphToBeatAnchor']:.3f} ({t['multiplierVsAnchor']:.2f}×)" if t else "-"
        print(f"{r['gpu']:<18} ${r['dph']:>6.3f} {r['estMinutes']:>7.1f}m ${r['estM1CostUsd']:>9.3f} {max_str:>20}")

    anchor = evaluation["anchor"]
    if anchor:
        print(f"\nDecision rule anchored to {anchor['gpu']} @ ${anchor['dph']:.3f}/hr (est. ${anchor['estM1CostUsd']:.3f}):")
        for t in evaluation["thresholds"]:
            if t["gpuSlug"] == anchor["gpuSlug"]:
                continue
            status = "BEAT" if t["beatsAnchor"] else "skip"
            print(
                f"  - Use {t['gpu']:<18} if <= ${t['maxDphToBeatAnchor']:.3f}/hr "
                f"({t['multiplierVsAnchor']:.2f}× anchor $/hr) [current ${t['currentDph']:.3f} -> {status}]"
            )
        print(f"  - Otherwise use {anchor['gpu']}.")

    best = evaluation["best"]
    if best:
        print(f"\nRecommended pick: {best['gpu']} @ ${best['dph']:.3f}/hr (est. ${best['estM1CostUsd']:.3f}, ~{best['estMinutes']:.1f} min)")

    if args.live and live_ranked_offers:
        print("\nTop Live Vast.ai Offers (sorted by predicted M1 $):")
        print(f"{'GPU':<16} {'Offer':>9} {'Mach':>7} {'$/hr':>7} {'Est$':>7} {'M1m':>6} {'RAM':>5} {'PCIe':>6} {'Platform':<17} CPU")
        print("-" * 112)
        for o in live_ranked_offers[:10]:
            print(
                f"{o['gpu']:<16} {o['offerId']:>9} {o['machineId']:>7} "
                f"${o['dph']:>6.3f} ${o['estM1CostUsd']:>6.3f} {o['estMinutes']:>5.1f} "
                f"{o['ramGiB']:>4.0f}G {str(o['pcieBwGBs'] or '-'):>5}G "
                f"{str(o['ramPlatform'])[:17]:<17} {str(o['cpuName'] or '')[:26]}"
            )
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Run and report a multi-GPU Vast.ai total-cost benchmark matrix for x-space."
    )
    parser.add_argument("--api-base", default="https://console.vast.ai/api/v0", help="Vast.ai API base URL.")
    parser.add_argument("--api-key-file", default=None, help="File containing Vast.ai API key (fallback: ~/VAST).")
    sub = parser.add_subparsers(dest="command", required=True)

    p_run = sub.add_parser("run", help="Run (or dry-run) a multi-GPU benchmark campaign on distinct Vast.ai machines.")
    p_run.add_argument("--campaign", default="qwen4-35b-m1", help="Campaign name under benchmarks/gpu-cost/ (default: qwen4-35b-m1).")
    p_run.add_argument("--campaign-dir", default=None, help="Explicit output directory (overrides --campaign path).")
    p_run.add_argument("--gpus", default=DEFAULT_GPUS, help=f"Comma-separated Blackwell GPUs (default: {DEFAULT_GPUS}).")
    p_run.add_argument("--trials", type=int, default=3, help="Number of distinct machines per GPU tier (default: 3).")
    p_run.add_argument("--model-slug", default=DEFAULT_MODEL_SLUG, help=f"Model slug prefix (default: {DEFAULT_MODEL_SLUG}).")
    p_run.add_argument("--model-id", default=DEFAULT_MODEL_ID, help=f"Model alias/ID (default: {DEFAULT_MODEL_ID}).")
    p_run.add_argument("--hf-repo", default=DEFAULT_HF_REPO, help=f"Hugging Face repo (default: {DEFAULT_HF_REPO}).")
    p_run.add_argument("--hf-file", default=DEFAULT_HF_FILE, help=f"Hugging Face .basalt filename (default: {DEFAULT_HF_FILE}).")
    p_run.add_argument("--from-milestone", type=int, default=1, help="Start milestone (default: 1).")
    p_run.add_argument("--to-milestone", type=int, default=1, help="End milestone (default: 1).")
    p_run.add_argument("--thinking", default="high", help="Pi thinking level (default: high).")
    p_run.add_argument("--skip-roles", action="store_true", help="Skip RFC/review/QA/remediation roles (default: full role pipeline).")
    p_run.add_argument("--kv", default="int8", help="Basalt KV cache format (default: int8).")
    p_run.add_argument("--max-context", type=int, default=262144, help="Basalt max-context tokens (default: 262144).")
    p_run.add_argument("--ple-io", default="direct", choices=("direct", "ram", "none"), help="Basalt PLE n-gram IO mode (default: direct; 'none' omits flag for dense models).")
    p_run.add_argument("--min-ram", type=float, default=48.0, help="Minimum host system RAM in GB (default: 48).")
    p_run.add_argument("--disk", type=float, default=120.0, help="Disk allocation in GB (default: 120).")
    p_run.add_argument("--min-pcie-bw", type=float, default=10.0, help="Minimum PCIe bandwidth in GB/s (default: 10; 0 to disable).")
    p_run.add_argument("--min-cpu-cores", type=float, default=8.0, help="Minimum effective CPU cores (default: 8; 0 to disable).")
    p_run.add_argument("--min-cuda", type=float, default=13.0, help="Minimum CUDA version (default: 13.0).")
    p_run.add_argument("--min-driver", default="580.95.05", help="Minimum NVIDIA driver version (default: 580.95.05).")
    p_run.add_argument("--min-inet-down", type=float, default=200.0, help="Minimum download Mbps (default: 200).")
    p_run.add_argument("--min-reliability", type=float, default=0.95, help="Minimum host reliability 0..1 (default: 0.95).")
    p_run.add_argument("--max-dph", type=float, default=None, help="Global maximum $/hr cap.")
    p_run.add_argument("--max-dph-by-gpu", default=None, help="Per-GPU $/hr caps (e.g. 5060ti=0.35,5070ti=0.45,5080=0.50,5090=0.90).")
    p_run.add_argument("--max-inet-down-cost", type=float, default=None, help="Optional maximum ingress cost ($/GB).")
    p_run.add_argument("--max-storage-cost", type=float, default=None, help="Optional maximum storage cost ($/GB/mo).")
    p_run.add_argument("--exclude-country", default="CN", help="Comma-separated country codes to exclude (default: CN).")
    p_run.add_argument("--exclude-machine", action="append", default=None, help="Machine ID(s) to exclude.")
    p_run.add_argument("--exclude-host", action="append", default=None, help="Host ID(s) to exclude.")
    p_run.add_argument("--unverified", action="store_true", help="Include unverified Vast.ai hosts.")
    p_run.add_argument("--limit", type=int, default=200, help="Max offers fetched per GPU search (default: 200).")
    p_run.add_argument("--concurrency", type=int, default=1, help="Max concurrent Vast.ai instances (default: 1).")
    p_run.add_argument("--image", default=None, help="Pinned container image (recommended: ghcr.io/xpid-dev/x-space-vast:v4-<short-sha>).")
    p_run.add_argument("--ssh-key", default=None, help="SSH private key path (default: ~/.ssh/id_ed25519).")
    p_run.add_argument("--hf-token-file", default=None, help="Hugging Face token file (default: ~/HF_VAST).")
    p_run.add_argument("--boot-timeout", type=int, default=1200, help="Boot timeout seconds (default: 1200).")
    p_run.add_argument("--poll-interval", type=int, default=30, help="Status poll interval seconds (default: 30).")
    p_run.add_argument("--ssh-grace-seconds", type=int, default=300, help="SSH outage grace seconds (default: 300).")
    p_run.add_argument("--timeout-seconds", type=int, default=21600, help="Per-session hard wall-clock ceiling in seconds (default: 21600 / 6h).")
    p_run.add_argument("--idle-timeout-seconds", type=int, default=1800, help="Activity-based idle/stall watchdog in seconds (default: 1800 / 30m).")
    p_run.add_argument("--max-hours", type=float, default=12.0, help="Per-trial wall-clock ceiling in hours (default: 12.0).")
    p_run.add_argument("--max-provision-attempts", type=int, default=3, help="Provision retry attempts per trial (default: 3).")
    p_run.add_argument("--resume", action="store_true", help="Skip already-completed trials and exclude their machines.")
    p_run.add_argument("--keep-instance", action="store_true", help="Do NOT destroy instances when done.")
    p_run.add_argument("--keep-on-error", action="store_true", help="Do NOT destroy failed instances.")
    p_run.add_argument("--dry-run", action="store_true", help="Preview selected distinct hosts without renting.")
    p_run.add_argument("--json", action="store_true", help="Emit JSON output in --dry-run mode.")
    p_run.set_defaults(func=cmd_run)

    p_rep = sub.add_parser("report", help="Generate RESULTS.md, results.json, and results.csv for a campaign.")
    p_rep.add_argument("--campaign", default="qwen4-35b-m1", help="Campaign name under benchmarks/gpu-cost/.")
    p_rep.add_argument("--campaign-dir", default=None, help="Explicit campaign directory.")
    p_rep.add_argument("--ref-tokens", type=int, default=DEFAULT_REF_TOKENS, help=f"Reference output tokens for normalized M1 comparison (default: {DEFAULT_REF_TOKENS}).")
    p_rep.set_defaults(func=cmd_report)

    p_adv = sub.add_parser("advise", help="Compute break-even $/hr thresholds and recommend the cheapest GPU tier.")
    p_adv.add_argument("--campaign", default="qwen4-35b-m1", help="Campaign name under benchmarks/gpu-cost/.")
    p_adv.add_argument("--campaign-dir", default=None, help="Explicit campaign directory.")
    p_adv.add_argument("--mode", default="normalized", choices=("normalized", "raw"), help="Use token-normalized or raw mean M1 time (default: normalized).")
    p_adv.add_argument("--ref-tokens", type=int, default=DEFAULT_REF_TOKENS, help=f"Reference output tokens for normalized mode (default: {DEFAULT_REF_TOKENS}).")
    p_adv.add_argument("--prices", default=None, help="Comma-separated GPU=$/hr values (e.g. 5060ti=0.15,5070ti=0.20,5080=0.25,5090=0.55).")
    p_adv.add_argument("--anchor", default=None, help="Anchor GPU for threshold rules (default: slowest GPU present).")
    p_adv.add_argument("--live", action="store_true", help="Query live Vast.ai offers (read-only) and rank by predicted M1 cost.")
    p_adv.add_argument("--include-disk", action="store_true", help="With --live, score effective $/hr including disk storage.")
    p_adv.add_argument("--min-ram", type=float, default=48.0, help="With --live, minimum host RAM in GB (default: 48).")
    p_adv.add_argument("--disk", type=float, default=120.0, help="With --live, disk size in GB (default: 120).")
    p_adv.add_argument("--min-pcie-bw", type=float, default=10.0, help="With --live, minimum PCIe GB/s (default: 10).")
    p_adv.add_argument("--min-cpu-cores", type=float, default=8.0, help="With --live, minimum effective CPU cores (default: 8).")
    p_adv.add_argument("--min-cuda", type=float, default=13.0, help="With --live, minimum CUDA version (default: 13.0).")
    p_adv.add_argument("--min-driver", default="580.95.05", help="With --live, minimum NVIDIA driver version.")
    p_adv.add_argument("--min-inet-down", type=float, default=200.0, help="With --live, minimum download Mbps (default: 200).")
    p_adv.add_argument("--min-reliability", type=float, default=0.95, help="With --live, minimum reliability 0..1 (default: 0.95).")
    p_adv.add_argument("--max-inet-down-cost", type=float, default=0.02, help="With --live, max ingress $/GB (default: 0.02).")
    p_adv.add_argument("--exclude-country", default="CN", help="With --live, comma-separated country codes to exclude.")
    p_adv.add_argument("--unverified", action="store_true", help="With --live, include unverified hosts.")
    p_adv.add_argument("--limit", type=int, default=200, help="With --live, max offers per GPU search.")
    p_adv.add_argument("--json", action="store_true", help="Emit machine-readable JSON output.")
    p_adv.set_defaults(func=cmd_advise)

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    try:
        return int(args.func(args))
    except KeyboardInterrupt:
        return 130
    except Exception as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
