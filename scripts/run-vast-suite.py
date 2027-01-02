#!/usr/bin/env python3
"""In-container single-model runner for x-space benchmarks using Basalt on Blackwell GPUs.

Designed to run inside ghcr.io/xpid-dev/x-space-vast (or any container with
Basalt, `hf` CLI, and baked /opt/{starter,docs,pi-config,bench-scripts}). Each
container executes strictly one model per run so a crash, OOM, or host issue
cannot ruin another model's benchmark:
  1. Validates the manifest and selects a single run (--run or 1-model file).
  2. Runs `basalt doctor` up front (fail fast before downloading the pack).
  3. Downloads the configured Hugging Face `.basalt` pack(s) with `hf download`
     into the per-run cache dir (honoring `HF_TOKEN` from the env file).
  4. Writes a v2 `basalt_config.json` and launches `basalt serve --config ...
     --health-loading 503` in its own process group.
  5. Polls `/health` until HTTP 200 AND `loaded: true` (when present).
  6. Generates a matching Pi `models.json` and runs `run-bench.sh --runtime local`.
  7. Enriches `meta.json` with hardware, Basalt version/config, and HF source.
  8. Terminates the server process group to free VRAM.
  9. Optionally deletes the per-model downloaded pack cache directory.
  10. Atomically updates `suite-status.json` on every state transition.
"""

from __future__ import annotations

import argparse
import copy
import datetime as dt
import glob
import json
import math
import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

SLUG_RE = re.compile(r"^[A-Za-z0-9._-]+$")
ALLOWED_BACKENDS = ("basalt", "custom")
ALLOWED_THINKING = ("off", "minimal", "low", "medium", "high", "xhigh", "max")
SECRET_ARG_FLAGS = ("--api-key", "--api-key-file", "--hf-token", "-hft")
HOST_ONLY_RUN_KEYS = (
    "gpu",
    "numGpus",
    "costCampaign",
    "minGpuRamGb",
    "minRamGb",
    "minDiskGb",
    "minPcieBw",
    "minCpuCores",
    "maxInetDownCost",
    "maxStorageCost",
)

DEFAULT_BASALT_ENGINE: dict[str, Any] = {
    "kv": "int8",
    "max-context": 262144,
    "vision": "dynamic",
    "reasoning-budget-tokens": 24576,
}

DEFAULT_MODEL_CONFIG: dict[str, Any] = {
    "providerName": "basalt",
    "reasoning": True,
    "thinkingLevelMap": {
        "off": "none",
        "minimal": None,
        "low": "low",
        "medium": "medium",
        "high": "high",
        "xhigh": "xhigh",
    },
    "input": ["text", "image"],
    "contextWindow": 262144,
    "maxTokens": 32768,
    "cost": {
        "input": 0,
        "output": 0,
        "cacheRead": 0,
        "cacheWrite": 0,
    },
    "compat": {
        "supportsStore": False,
        "supportsDeveloperRole": False,
        "supportsReasoningEffort": True,
        "thinkingFormat": "openai",
        "supportsUsageInStreaming": True,
        "maxTokensField": "max_tokens",
        "supportsStrictMode": False,
    },
}

DEFAULT_SUITE_DEFAULTS: dict[str, Any] = {
    "backend": "basalt",
    "port": 8001,
    "thinking": "high",
    "fromMilestone": 1,
    "toMilestone": 8,
    "timeoutSeconds": 21600,
    "idleTimeoutSeconds": 1800,
    "skipRoles": False,
    "continueOnError": False,
    "keepWork": False,
    "cleanupModelCache": True,
    "startupTimeoutSeconds": 1800,
    "downloadTimeoutSeconds": 3600,
    "gpu": None,
    "numGpus": None,
    "costCampaign": None,
    "minGpuRamGb": None,
    "minRamGb": None,
    "minDiskGb": None,
    "minPcieBw": None,
    "minCpuCores": None,
    "maxInetDownCost": None,
    "maxStorageCost": None,
    "basaltEngine": DEFAULT_BASALT_ENGINE,
    "basaltServer": {},
    "serverArgs": [],
    "modelConfig": {},
}

_STOP_EVENT = threading.Event()
_STOP_SIGNAL_NAME: str | None = None
_ACTIVE_PGIDS: list[int] = []
_ACTIVE_PGIDS_LOCK = threading.Lock()


class SuiteValidationError(ValueError):
    """Raised when a suite manifest fails schema validation."""


def utc_now() -> str:
    return dt.datetime.now(dt.timezone.utc).isoformat()


def deep_merge(base: dict[str, Any], override: dict[str, Any]) -> dict[str, Any]:
    out = copy.deepcopy(base)
    for key, val in override.items():
        if isinstance(val, dict) and isinstance(out.get(key), dict):
            out[key] = deep_merge(out[key], val)
        else:
            out[key] = copy.deepcopy(val)
    return out


def atomic_write_json(path: Path, data: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=f".{path.name}.", suffix=".tmp", dir=str(path.parent))
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            json.dump(data, fh, indent=2)
            fh.write("\n")
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(tmp_name, path)
    except Exception:
        try:
            os.unlink(tmp_name)
        except OSError:
            pass
        raise


def load_env_file(path: Path) -> None:
    """Load simple KEY=VALUE lines into os.environ without overwriting existing keys."""
    if not path.is_file():
        raise FileNotFoundError(f"Env file not found: {path}")
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[len("export ") :].strip()
        if "=" not in line:
            continue
        key, val = line.split("=", 1)
        key = key.strip()
        if not re.match(r"^[A-Za-z_][A-Za-z0-9_]*$", key):
            continue
        val = val.strip()
        if len(val) >= 2 and val[0] == val[-1] and val[0] in ("'", '"'):
            val = val[1:-1]
        os.environ.setdefault(key, val)


def ensure_container_env(opt_dir: Path) -> None:
    os.environ.setdefault("PI_OFFLINE", "1")
    os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/ms-playwright")
    scripts_dir = str(opt_dir / "bench-scripts")
    os.environ.setdefault("HARNESS_SCRIPTS", scripts_dir)
    current_path = os.environ.get("PATH", "")
    path_parts = [p for p in current_path.split(":") if p]
    for prefix in ("/usr/local/bin", "/opt/basalt/bin", scripts_dir):
        if prefix not in path_parts:
            path_parts.insert(0, prefix)
    os.environ["PATH"] = ":".join(path_parts)


def read_image_meta(opt_dir: Path) -> dict[str, Any]:
    meta_path = opt_dir / "bench-image-meta.json"
    if meta_path.is_file():
        try:
            data = json.loads(meta_path.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return data
        except Exception:
            pass
    return {}


def compute_run_dir_name(name: str, image_meta: dict[str, Any]) -> str:
    version = str(image_meta.get("benchVersion") or "v4")
    revision = str(image_meta.get("imageRevision") or "unknown")
    if revision in ("unknown", "uncommitted"):
        short_sha = revision
    else:
        short_sha = revision[:7]
    return f"{name}-{version}-{short_sha}"


def _require_int(val: Any, field: str, lo: int, hi: int | None = None) -> int:
    if isinstance(val, bool) or not isinstance(val, int):
        raise SuiteValidationError(f"{field} must be an integer (got {val!r})")
    if val < lo or (hi is not None and val > hi):
        bound = f"{lo}..{hi}" if hi is not None else f">= {lo}"
        raise SuiteValidationError(f"{field} must be in {bound} (got {val})")
    return val


def _require_optional_positive_number(val: Any, field: str) -> float | None:
    if val is None:
        return None
    if isinstance(val, bool) or not isinstance(val, (int, float)):
        raise SuiteValidationError(f"{field} must be a positive number (got {val!r})")
    num = float(val)
    if not math.isfinite(num) or num <= 0:
        raise SuiteValidationError(f"{field} must be a positive finite number (got {val!r})")
    return num


def _require_str_list(val: Any, field: str) -> list[str]:
    if not isinstance(val, list) or not all(isinstance(x, str) for x in val):
        raise SuiteValidationError(f"{field} must be a list of strings")
    return list(val)


def resolve_run_spec(defaults: dict[str, Any], run: dict[str, Any], index: int) -> dict[str, Any]:
    if not isinstance(run, dict):
        raise SuiteValidationError(f"runs[{index}] must be an object")

    name = run.get("name")
    if not isinstance(name, str) or not SLUG_RE.match(name):
        raise SuiteValidationError(f"runs[{index}].name must match {SLUG_RE.pattern} (got {name!r})")

    merged = deep_merge(DEFAULT_SUITE_DEFAULTS, defaults)
    for key in (
        "backend",
        "port",
        "thinking",
        "fromMilestone",
        "toMilestone",
        "timeoutSeconds",
        "idleTimeoutSeconds",
        "skipRoles",
        "continueOnError",
        "keepWork",
        "cleanupModelCache",
        "startupTimeoutSeconds",
        "downloadTimeoutSeconds",
        "gpu",
        "numGpus",
        "costCampaign",
        "minGpuRamGb",
        "minRamGb",
        "minDiskGb",
        "minPcieBw",
        "minCpuCores",
        "maxInetDownCost",
        "maxStorageCost",
        "hfRepo",
        "hfFile",
        "hfExtraFiles",
        "modelPath",
        "healthUrl",
        "baseUrl",
        "serverCommand",
        "serverArgs",
        "modelId",
    ):
        if key in run:
            merged[key] = copy.deepcopy(run[key])

    extra_args = _require_str_list(run.get("extraServerArgs", []), f"runs[{index}].extraServerArgs")
    server_args = _require_str_list(merged.get("serverArgs", []), f"runs[{index}].serverArgs")
    if "serverArgs" in run:
        merged["serverArgs"] = server_args
    else:
        merged["serverArgs"] = server_args + extra_args

    hf_extra_files = _require_str_list(merged.get("hfExtraFiles", []), f"runs[{index}].hfExtraFiles")
    merged["hfExtraFiles"] = hf_extra_files

    defaults_engine = defaults.get("basaltEngine") or {}
    if not isinstance(defaults_engine, dict):
        raise SuiteValidationError("defaults.basaltEngine must be an object")
    run_engine = run.get("basaltEngine") or {}
    if not isinstance(run_engine, dict):
        raise SuiteValidationError(f"runs[{index}].basaltEngine must be an object")
    merged["basaltEngine"] = deep_merge(deep_merge(DEFAULT_BASALT_ENGINE, defaults_engine), run_engine)

    defaults_server = defaults.get("basaltServer") or {}
    if not isinstance(defaults_server, dict):
        raise SuiteValidationError("defaults.basaltServer must be an object")
    run_server = run.get("basaltServer") or {}
    if not isinstance(run_server, dict):
        raise SuiteValidationError(f"runs[{index}].basaltServer must be an object")
    merged["basaltServer"] = deep_merge(defaults_server, run_server)

    for forbid_key in ("api-key", "api-key-file"):
        if forbid_key in merged["basaltServer"] or forbid_key in merged["basaltEngine"]:
            raise SuiteValidationError(f"runs[{index}]: '{forbid_key}' is not allowed in basalt config")

    base_model_cfg = deep_merge(DEFAULT_MODEL_CONFIG, defaults.get("modelConfig") or {})
    run_model_cfg = run.get("modelConfig") or {}
    if not isinstance(run_model_cfg, dict):
        raise SuiteValidationError(f"runs[{index}].modelConfig must be an object")
    merged["modelConfig"] = deep_merge(base_model_cfg, run_model_cfg)

    backend = merged["backend"]
    if backend not in ALLOWED_BACKENDS:
        raise SuiteValidationError(f"runs[{index}].backend must be one of {ALLOWED_BACKENDS} (got {backend!r})")

    port = _require_int(merged["port"], f"runs[{index}].port", 1, 65535)
    merged["port"] = port

    thinking = merged["thinking"]
    if thinking not in ALLOWED_THINKING:
        raise SuiteValidationError(f"runs[{index}].thinking must be one of {ALLOWED_THINKING} (got {thinking!r})")

    from_m = _require_int(merged["fromMilestone"], f"runs[{index}].fromMilestone", 1, 8)
    to_m = _require_int(merged["toMilestone"], f"runs[{index}].toMilestone", 1, 8)
    if from_m > to_m:
        raise SuiteValidationError(f"runs[{index}]: fromMilestone ({from_m}) > toMilestone ({to_m})")

    _require_int(merged["timeoutSeconds"], f"runs[{index}].timeoutSeconds", 1)
    _require_int(merged["idleTimeoutSeconds"], f"runs[{index}].idleTimeoutSeconds", 0)
    _require_int(merged["startupTimeoutSeconds"], f"runs[{index}].startupTimeoutSeconds", 1)
    _require_int(merged["downloadTimeoutSeconds"], f"runs[{index}].downloadTimeoutSeconds", 1)
    if merged.get("gpu") is not None and (not isinstance(merged["gpu"], str) or not merged["gpu"].strip()):
        raise SuiteValidationError(f"runs[{index}].gpu must be a non-empty string")
    if merged.get("numGpus") is not None:
        merged["numGpus"] = _require_int(merged["numGpus"], f"runs[{index}].numGpus", 1)
    if merged.get("costCampaign") is not None and (
        not isinstance(merged["costCampaign"], str) or not merged["costCampaign"].strip()
    ):
        raise SuiteValidationError(f"runs[{index}].costCampaign must be a non-empty string")
    merged["minGpuRamGb"] = _require_optional_positive_number(merged.get("minGpuRamGb"), f"runs[{index}].minGpuRamGb")
    merged["minRamGb"] = _require_optional_positive_number(merged.get("minRamGb"), f"runs[{index}].minRamGb")
    merged["minDiskGb"] = _require_optional_positive_number(merged.get("minDiskGb"), f"runs[{index}].minDiskGb")
    merged["minPcieBw"] = _require_optional_positive_number(merged.get("minPcieBw"), f"runs[{index}].minPcieBw")
    merged["minCpuCores"] = _require_optional_positive_number(merged.get("minCpuCores"), f"runs[{index}].minCpuCores")
    merged["maxInetDownCost"] = _require_optional_positive_number(merged.get("maxInetDownCost"), f"runs[{index}].maxInetDownCost")
    merged["maxStorageCost"] = _require_optional_positive_number(merged.get("maxStorageCost"), f"runs[{index}].maxStorageCost")

    for bool_key in ("skipRoles", "continueOnError", "keepWork", "cleanupModelCache"):
        if not isinstance(merged[bool_key], bool):
            raise SuiteValidationError(f"runs[{index}].{bool_key} must be a boolean")

    model_id = merged.get("modelId") or name
    if not isinstance(model_id, str) or not model_id.strip():
        raise SuiteValidationError(f"runs[{index}].modelId must be a non-empty string")
    merged["modelId"] = model_id
    merged["name"] = name

    if backend == "basalt":
        hf_repo = merged.get("hfRepo")
        hf_file = merged.get("hfFile")
        model_path = merged.get("modelPath")
        if model_path is not None and (not isinstance(model_path, str) or not model_path.strip()):
            raise SuiteValidationError(f"runs[{index}].modelPath must be a non-empty string")
        if not model_path:
            if not isinstance(hf_repo, str) or not hf_repo.strip():
                raise SuiteValidationError(f"runs[{index}] ({name}): basalt requires modelPath or hfRepo + hfFile")
            if not isinstance(hf_file, str) or not hf_file.strip():
                raise SuiteValidationError(f"runs[{index}] ({name}): basalt with hfRepo requires non-empty hfFile")
        merged["healthUrl"] = merged.get("healthUrl") or f"http://127.0.0.1:{port}/health"
        merged["baseUrl"] = merged.get("baseUrl") or f"http://127.0.0.1:{port}/v1"
    else:
        cmd = merged.get("serverCommand")
        if not isinstance(cmd, list) or not cmd or not all(isinstance(x, str) and x for x in cmd):
            raise SuiteValidationError(f"runs[{index}] ({name}): custom backend requires non-empty serverCommand list")
        merged["healthUrl"] = merged.get("healthUrl") or f"http://127.0.0.1:{port}/health"
        merged["baseUrl"] = merged.get("baseUrl") or f"http://127.0.0.1:{port}/v1"

    return merged


def load_and_validate_suite(path: Path) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:
        raise SuiteValidationError(f"Failed to parse suite manifest {path}: {exc}") from exc

    if not isinstance(raw, dict):
        raise SuiteValidationError("Suite manifest must be a JSON object")
    if raw.get("schemaVersion") != 1:
        raise SuiteValidationError(f"Unsupported schemaVersion: {raw.get('schemaVersion')!r} (expected 1)")

    defaults = raw.get("defaults") or {}
    if not isinstance(defaults, dict):
        raise SuiteValidationError("defaults must be an object")

    runs_raw = raw.get("runs")
    if not isinstance(runs_raw, list) or not runs_raw:
        raise SuiteValidationError("runs must be a non-empty list")

    resolved: list[dict[str, Any]] = []
    seen_names: set[str] = set()
    for idx, entry in enumerate(runs_raw):
        spec = resolve_run_spec(defaults, entry, idx)
        if spec["name"] in seen_names:
            raise SuiteValidationError(f"Duplicate run name: {spec['name']!r}")
        seen_names.add(spec["name"])
        resolved.append(spec)

    return defaults, resolved


def filter_runs(specs: list[dict[str, Any]], run_names: list[str] | None = None) -> list[dict[str, Any]]:
    """Filter resolved specs by repeatable/comma-separated run names, preserving manifest order."""
    if not run_names:
        return list(specs)
    requested: list[str] = []
    for raw in run_names:
        for part in str(raw).split(","):
            name = part.strip()
            if name:
                requested.append(name)
    if not requested:
        raise SuiteValidationError("No run names provided to --run")
    available = [s["name"] for s in specs]
    available_set = set(available)
    unknown = [n for n in requested if n not in available_set]
    if unknown:
        raise SuiteValidationError(
            f"Unknown run name(s): {', '.join(unknown)}. Available: {', '.join(available)}"
        )
    wanted = set(requested)
    return [s for s in specs if s["name"] in wanted]


def select_single_run(specs: list[dict[str, Any]], run_name: str | None = None) -> dict[str, Any]:
    """Select strictly one run for single-model-per-container execution."""
    if run_name is not None:
        matched = filter_runs(specs, [run_name])
        if len(matched) != 1:
            raise SuiteValidationError(
                f"Expected exactly 1 run for --run {run_name!r} (got {len(matched)})"
            )
        return matched[0]
    if len(specs) != 1:
        names = ", ".join(s["name"] for s in specs)
        raise SuiteValidationError(
            f"Each container supports one model at a time, but manifest contains {len(specs)} runs "
            f"({names}). Pass --run <name>, provide a single-model manifest, or use "
            "scripts/vast-run.py to launch one instance per model."
        )
    return specs[0]


def build_single_run_manifest(raw_manifest: dict[str, Any], run_name: str) -> dict[str, Any]:
    """Slice a multi-model manifest into a single-model v1 manifest, stripping host-only keys."""
    raw_runs = raw_manifest.get("runs")
    if not isinstance(raw_runs, list):
        raise SuiteValidationError("runs must be a non-empty list")
    matched = [r for r in raw_runs if isinstance(r, dict) and r.get("name") == run_name]
    if len(matched) != 1:
        raise SuiteValidationError(f"Run {run_name!r} not found uniquely in manifest")
    raw_defaults = raw_manifest.get("defaults") or {}
    if not isinstance(raw_defaults, dict):
        raise SuiteValidationError("defaults must be an object")
    defaults = {
        k: copy.deepcopy(v)
        for k, v in raw_defaults.items()
        if k not in HOST_ONLY_RUN_KEYS
    }
    entry = {
        k: copy.deepcopy(v)
        for k, v in matched[0].items()
        if k not in HOST_ONLY_RUN_KEYS
    }
    return {
        "schemaVersion": 1,
        "defaults": defaults,
        "runs": [entry],
    }


def effective_ram_mib(hardware: dict[str, Any] | None) -> int | None:
    """Return container-effective RAM in MiB (minimum of host RAM and cgroup limit)."""
    if not isinstance(hardware, dict):
        return None
    candidates: list[int] = []
    for key in ("effectiveRamMiB", "cgroupRamMiB", "ramMiB"):
        val = hardware.get(key)
        if isinstance(val, (int, float)) and not isinstance(val, bool) and val > 0:
            candidates.append(int(val))
    return min(candidates) if candidates else None


def effective_cpu_count(hardware: dict[str, Any] | None) -> int:
    """Return container-effective CPU count (respecting cgroup CPU quota when present)."""
    if not isinstance(hardware, dict):
        return max(1, int(os.cpu_count() or 4))
    eff = hardware.get("effectiveCpuCount")
    if isinstance(eff, (int, float)) and not isinstance(eff, bool) and eff > 0:
        return max(1, int(eff))
    host_cpus = hardware.get("cpuCount")
    quota = hardware.get("cgroupCpuQuota")
    base = int(host_cpus) if isinstance(host_cpus, (int, float)) and not isinstance(host_cpus, bool) and host_cpus > 0 else int(os.cpu_count() or 4)
    if isinstance(quota, (int, float)) and not isinstance(quota, bool) and quota > 0:
        return max(1, min(base, int(math.ceil(float(quota)))))
    return max(1, base)


def primary_gpu_vram_mib(hardware: dict[str, Any] | None) -> int | None:
    """Return primary GPU VRAM in MiB when detected."""
    if not isinstance(hardware, dict):
        return None
    gpus = hardware.get("gpus")
    if isinstance(gpus, list) and gpus and isinstance(gpus[0], dict):
        mem = gpus[0].get("memoryMiB")
        if isinstance(mem, (int, float)) and not isinstance(mem, bool) and mem > 0:
            return int(mem)
    return None


def recommended_conversation_cache_mib(hardware: dict[str, Any] | None) -> int:
    """Scale Basalt RAM conversation parking budget safely by container-effective RAM and GPU VRAM."""
    ram_mib = effective_ram_mib(hardware)
    if ram_mib is None or ram_mib < 64 * 1024:
        return 0
    vram_mib = primary_gpu_vram_mib(hardware)
    # 16 GB-class cards spill MoE experts into system RAM; keep RAM free for experts + coding workload
    if vram_mib is not None and vram_mib < 24 * 1024:
        if ram_mib < 96 * 1024:
            return 0
        if ram_mib < 160 * 1024:
            return 8192
        return 16384
    if ram_mib >= 160 * 1024:
        return 32768
    if ram_mib >= 96 * 1024:
        return 16384
    return 8192


def recommended_ram_reserve_mib(hardware: dict[str, Any] | None) -> int | None:
    """Return a conservative host RAM reserve on 16 GB-class GPUs sharing the container with coding tools."""
    vram_mib = primary_gpu_vram_mib(hardware)
    if vram_mib is None or vram_mib >= 24 * 1024:
        return None
    ram_mib = effective_ram_mib(hardware)
    if ram_mib is None:
        return 8192
    if ram_mib <= 96 * 1024:
        return 10240
    return 8192


def recommended_subagent_concurrency(basalt_config: dict[str, Any] | None) -> int:
    """Match subagent concurrency to Basalt's configured max-running slots (default 1)."""
    if isinstance(basalt_config, dict):
        for section_key in ("engine", "server"):
            section = basalt_config.get(section_key)
            if not isinstance(section, dict):
                continue
            for key in ("max-running", "max_running"):
                raw = section.get(key)
                if isinstance(raw, int) and not isinstance(raw, bool) and raw > 0:
                    return raw
    return 1


def build_basalt_config(
    spec: dict[str, Any],
    model_file_path: Path,
    hardware: dict[str, Any] | None = None,
) -> dict[str, Any]:
    engine_cfg = copy.deepcopy(spec.get("basaltEngine") or {})
    gpu = engine_cfg.pop("gpu", 0)
    gpu_mode = engine_cfg.pop("gpu-mode", None)
    gpu_share = engine_cfg.pop("gpu-share", None)
    has_cache_cfg = "conversation-cache-mib" in engine_cfg or "conversation_cache_mib" in engine_cfg
    if not has_cache_cfg:
        cache_mib = recommended_conversation_cache_mib(hardware)
        if cache_mib > 0:
            engine_cfg["conversation-cache-mib"] = cache_mib
            if "conversation-cache-eviction" not in engine_cfg and "conversation_cache_eviction" not in engine_cfg:
                engine_cfg["conversation-cache-eviction"] = "value"
    has_reserve_cfg = "ram-reserve-mib" in engine_cfg or "ram_reserve_mib" in engine_cfg
    if not has_reserve_cfg:
        reserve_mib = recommended_ram_reserve_mib(hardware)
        if reserve_mib is not None:
            engine_cfg["ram-reserve-mib"] = reserve_mib
    server_cfg = copy.deepcopy(spec.get("basaltServer") or {})
    server_cfg.setdefault("host", "127.0.0.1")
    server_cfg.setdefault("port", int(spec["port"]))

    model_entry: dict[str, Any] = {
        "model": str(model_file_path),
        "alias": spec["modelId"],
        "gpu": gpu,
    }
    if gpu_mode is not None:
        model_entry["gpu-mode"] = gpu_mode
    if gpu_share is not None:
        model_entry["gpu-share"] = gpu_share
    return {
        "version": 2,
        "engine": engine_cfg,
        "models": [model_entry],
        "server": server_cfg,
    }


def build_download_commands(spec: dict[str, Any], run_cache_dir: Path) -> list[list[str]]:
    if spec.get("modelPath") or not spec.get("hfRepo") or not spec.get("hfFile"):
        return []
    files = [spec["hfFile"], *spec.get("hfExtraFiles", [])]
    return [
        ["hf", "download", spec["hfRepo"], filename, "--local-dir", str(run_cache_dir)]
        for filename in files
    ]


def build_server_command(spec: dict[str, Any], basalt_config_path: Path | None = None) -> list[str]:
    if spec["backend"] == "custom":
        return list(spec["serverCommand"])
    if basalt_config_path is None:
        raise ValueError("basalt backend requires basalt_config_path")
    return [
        "basalt",
        "serve",
        "--config",
        str(basalt_config_path),
        "--health-loading",
        "503",
        *list(spec.get("serverArgs") or []),
    ]


def sanitize_args(args: list[str]) -> list[str]:
    sanitized: list[str] = []
    redact_next = False
    for arg in args:
        if redact_next:
            sanitized.append("[REDACTED]")
            redact_next = False
            continue
        matched_eq = False
        for flag in SECRET_ARG_FLAGS:
            if arg == flag:
                sanitized.append(arg)
                redact_next = True
                matched_eq = True
                break
            if arg.startswith(f"{flag}="):
                sanitized.append(f"{flag}=[REDACTED]")
                matched_eq = True
                break
        if not matched_eq:
            sanitized.append(arg)
    return sanitized


def build_models_json(spec: dict[str, Any]) -> dict[str, Any]:
    mc = spec["modelConfig"]
    provider_name = str(mc.get("providerName") or "basalt")
    model_entry: dict[str, Any] = {
        "id": spec["modelId"],
        "name": spec.get("name"),
        "reasoning": bool(mc.get("reasoning", True)),
        "thinkingLevelMap": copy.deepcopy(mc.get("thinkingLevelMap", DEFAULT_MODEL_CONFIG["thinkingLevelMap"])),
        "input": copy.deepcopy(mc.get("input", DEFAULT_MODEL_CONFIG["input"])),
        "contextWindow": int(mc.get("contextWindow", 262144)),
        "maxTokens": int(mc.get("maxTokens", 32768)),
        "cost": copy.deepcopy(mc.get("cost", DEFAULT_MODEL_CONFIG["cost"])),
    }
    sampling = mc.get("samplingParams")
    if isinstance(sampling, dict) and sampling:
        model_entry["samplingParams"] = copy.deepcopy(sampling)
    return {
        "$schema": "https://pi.dev/schemas/models.schema.json",
        "providers": {
            provider_name: {
                "baseUrl": spec["baseUrl"],
                "api": "openai-completions",
                "apiKey": "${MODEL_API_KEY}",
                "authHeader": True,
                "compat": copy.deepcopy(mc.get("compat", DEFAULT_MODEL_CONFIG["compat"])),
                "models": [model_entry],
            }
        },
    }


def _read_cgroup_ram_mib(cgroup_root: Path = Path("/sys/fs/cgroup")) -> int | None:
    """Read cgroup v2/v1 memory limit in MiB if capped below 1 PiB."""
    for rel in ("memory.max", "memory/memory.limit_in_bytes"):
        path = cgroup_root / rel
        if not path.is_file():
            continue
        try:
            raw = path.read_text(encoding="utf-8").strip()
            if not raw or raw == "max":
                continue
            val = int(raw)
            if 0 < val < (1 << 50):
                return val // (1024 * 1024)
        except (OSError, ValueError):
            continue
    return None


def _read_cgroup_cpu_quota(cgroup_root: Path = Path("/sys/fs/cgroup")) -> float | None:
    """Read cgroup v2/v1 effective CPU quota (number of logical CPUs) if capped."""
    cpu_max = cgroup_root / "cpu.max"
    if cpu_max.is_file():
        try:
            parts = cpu_max.read_text(encoding="utf-8").strip().split()
            if len(parts) >= 2 and parts[0] != "max":
                quota, period = int(parts[0]), int(parts[1])
                if quota > 0 and period > 0:
                    return round(quota / period, 2)
        except (OSError, ValueError):
            pass
    quota_v1 = cgroup_root / "cpu/cpu.cfs_quota_us"
    period_v1 = cgroup_root / "cpu/cpu.cfs_period_us"
    if quota_v1.is_file() and period_v1.is_file():
        try:
            quota = int(quota_v1.read_text(encoding="utf-8").strip())
            period = int(period_v1.read_text(encoding="utf-8").strip())
            if quota > 0 and period > 0:
                return round(quota / period, 2)
        except (OSError, ValueError):
            pass
    return None


def _parse_cpuinfo(path: Path = Path("/proc/cpuinfo")) -> dict[str, Any]:
    info: dict[str, Any] = {"cpuModel": None, "avx2": None, "avx512": None}
    if not path.is_file():
        return info
    try:
        for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
            if info["cpuModel"] is None and line.lower().startswith("model name"):
                _, _, val = line.partition(":")
                if val.strip():
                    info["cpuModel"] = val.strip()
            if info["avx2"] is None and line.lower().startswith("flags"):
                _, _, val = line.partition(":")
                flags = set(val.strip().split())
                info["avx2"] = "avx2" in flags
                info["avx512"] = "avx512f" in flags
            if info["cpuModel"] is not None and info["avx2"] is not None:
                break
    except OSError:
        pass
    return info


def _parse_optional_int(raw: str) -> int | None:
    try:
        return int(float(raw.strip()))
    except (ValueError, TypeError):
        return None


def _parse_optional_float(raw: str) -> float | None:
    try:
        return float(raw.strip())
    except (ValueError, TypeError):
        return None


def detect_hardware(cgroup_root: Path = Path("/sys/fs/cgroup")) -> dict[str, Any]:
    cpu_count = os.cpu_count() or 0
    cgroup_ram = _read_cgroup_ram_mib(cgroup_root)
    cgroup_cpu = _read_cgroup_cpu_quota(cgroup_root)
    cpu_info = _parse_cpuinfo()
    hw: dict[str, Any] = {
        "gpus": [],
        "cpuCount": cpu_count,
        "cgroupCpuQuota": cgroup_cpu,
        "effectiveCpuCount": (
            max(1, min(cpu_count, int(math.ceil(cgroup_cpu))))
            if (cgroup_cpu is not None and cpu_count > 0)
            else (max(1, int(math.ceil(cgroup_cpu))) if cgroup_cpu is not None else cpu_count)
        ),
        "cpuModel": cpu_info["cpuModel"],
        "avx2": cpu_info["avx2"],
        "avx512": cpu_info["avx512"],
        "ramMiB": None,
        "cgroupRamMiB": cgroup_ram,
        "effectiveRamMiB": None,
        "nvidiaDriver": None,
        "basaltVersion": None,
    }
    try:
        with open("/proc/meminfo", encoding="utf-8") as fh:
            for line in fh:
                if line.startswith("MemTotal:"):
                    parts = line.split()
                    if len(parts) >= 2:
                        hw["ramMiB"] = int(parts[1]) // 1024
                    break
    except OSError:
        pass

    hw["effectiveRamMiB"] = effective_ram_mib(hw)

    if shutil.which("nvidia-smi"):
        try:
            proc = subprocess.run(
                [
                    "nvidia-smi",
                    "--query-gpu=name,memory.total,driver_version,pcie.link.gen.current,pcie.link.width.current,power.limit",
                    "--format=csv,noheader,nounits",
                ],
                capture_output=True,
                text=True,
                timeout=10,
                check=False,
            )
            if proc.returncode != 0 or not proc.stdout.strip():
                proc = subprocess.run(
                    ["nvidia-smi", "--query-gpu=name,memory.total,driver_version", "--format=csv,noheader,nounits"],
                    capture_output=True,
                    text=True,
                    timeout=10,
                    check=False,
                )
            if proc.returncode == 0:
                for line in proc.stdout.strip().splitlines():
                    cols = [c.strip() for c in line.split(",")]
                    if len(cols) >= 3:
                        gpu_entry: dict[str, Any] = {"name": cols[0], "memoryMiB": int(float(cols[1]))}
                        if len(cols) >= 6:
                            pcie_gen = _parse_optional_int(cols[3])
                            pcie_width = _parse_optional_int(cols[4])
                            power_limit = _parse_optional_float(cols[5])
                            if pcie_gen is not None:
                                gpu_entry["pcieGen"] = pcie_gen
                            if pcie_width is not None:
                                gpu_entry["pcieWidth"] = pcie_width
                            if power_limit is not None:
                                gpu_entry["powerLimitW"] = power_limit
                        hw["gpus"].append(gpu_entry)
                        hw["nvidiaDriver"] = cols[2]
        except Exception:
            pass

    if shutil.which("basalt"):
        try:
            proc = subprocess.run(
                ["basalt", "--version"],
                capture_output=True,
                text=True,
                timeout=10,
                check=False,
            )
            combined = (proc.stdout or proc.stderr or "").strip()
            if combined:
                hw["basaltVersion"] = combined.splitlines()[0][:200]
        except Exception:
            pass

    return hw


def run_basalt_doctor(log_path: Path, timeout_seconds: int = 120) -> tuple[bool, str]:
    if not shutil.which("basalt"):
        return False, "basalt binary not found on PATH"
    try:
        proc = subprocess.run(
            ["basalt", "doctor"],
            capture_output=True,
            text=True,
            timeout=timeout_seconds,
            check=False,
        )
    except Exception as exc:
        return False, f"basalt doctor failed to execute: {exc}"
    output = ((proc.stdout or "") + ("\n" + proc.stderr if proc.stderr else "")).strip()
    log_path.parent.mkdir(parents=True, exist_ok=True)
    log_path.write_text(output + "\n", encoding="utf-8")
    if proc.returncode != 0:
        return False, f"basalt doctor failed (exit {proc.returncode}):\n{output[-2000:]}"
    return True, output


def _register_pgid(pgid: int) -> None:
    with _ACTIVE_PGIDS_LOCK:
        if pgid not in _ACTIVE_PGIDS:
            _ACTIVE_PGIDS.append(pgid)


def _unregister_pgid(pgid: int) -> None:
    with _ACTIVE_PGIDS_LOCK:
        if pgid in _ACTIVE_PGIDS:
            _ACTIVE_PGIDS.remove(pgid)


def terminate_process_group(proc: subprocess.Popen[Any] | None, grace_seconds: float = 15.0) -> None:
    if proc is None:
        return
    pgid = proc.pid
    try:
        if proc.poll() is None:
            os.killpg(pgid, signal.SIGTERM)
            deadline = time.monotonic() + grace_seconds
            while time.monotonic() < deadline:
                if proc.poll() is not None:
                    break
                time.sleep(0.25)
            if proc.poll() is None:
                os.killpg(pgid, signal.SIGKILL)
                proc.wait(timeout=10)
    except ProcessLookupError:
        pass
    except Exception:
        try:
            os.killpg(pgid, signal.SIGKILL)
        except Exception:
            pass
    finally:
        _unregister_pgid(pgid)


def _signal_handler(signum: int, _frame: Any) -> None:
    global _STOP_SIGNAL_NAME
    try:
        _STOP_SIGNAL_NAME = signal.Signals(signum).name
    except ValueError:
        _STOP_SIGNAL_NAME = str(signum)
    _STOP_EVENT.set()
    with _ACTIVE_PGIDS_LOCK:
        pgids = list(_ACTIVE_PGIDS)
    for pgid in pgids:
        try:
            os.killpg(pgid, signal.SIGTERM)
        except ProcessLookupError:
            pass


def tail_file(path: Path, max_lines: int = 40) -> str:
    if not path.is_file():
        return ""
    try:
        lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
        return "\n".join(lines[-max_lines:])
    except Exception:
        return ""


def download_model_files(
    spec: dict[str, Any],
    run_cache_dir: Path,
    log_path: Path,
) -> Path:
    if spec.get("modelPath"):
        local = Path(spec["modelPath"])
        if not local.is_file() or local.stat().st_size <= 0:
            raise RuntimeError(f"Configured modelPath not found or empty: {local}")
        return local

    files = [spec["hfFile"], *spec.get("hfExtraFiles", [])]
    timeout_s = int(spec["downloadTimeoutSeconds"])
    deadline = time.monotonic() + timeout_s
    log_path.parent.mkdir(parents=True, exist_ok=True)
    env = dict(os.environ)

    with log_path.open("w", encoding="utf-8") as log_fh:
        for filename in files:
            target = run_cache_dir / filename
            if target.is_file() and target.stat().st_size > 0:
                log_fh.write(f"[download] Reusing existing {target}\n")
                log_fh.flush()
                continue
            cmd = ["hf", "download", spec["hfRepo"], filename, "--local-dir", str(run_cache_dir)]
            log_fh.write(f"[download] Running: {' '.join(cmd)}\n")
            log_fh.flush()
            proc = subprocess.Popen(
                cmd,
                stdout=log_fh,
                stderr=subprocess.STDOUT,
                env=env,
                start_new_session=True,
            )
            _register_pgid(proc.pid)
            try:
                while proc.poll() is None:
                    if _STOP_EVENT.is_set():
                        terminate_process_group(proc)
                        raise RuntimeError(f"download interrupted by signal {_STOP_SIGNAL_NAME or 'unknown'}")
                    if time.monotonic() >= deadline:
                        terminate_process_group(proc)
                        raise RuntimeError(f"download timed out after {timeout_s}s for {spec['hfRepo']}/{filename}")
                    _STOP_EVENT.wait(timeout=0.5)
                rc = proc.wait()
            finally:
                _unregister_pgid(proc.pid)
            if rc != 0:
                tail = tail_file(log_path)
                detail = f"hf download failed (exit {rc}) for {spec['hfRepo']}/{filename}"
                if tail:
                    detail += f"\n{tail}"
                raise RuntimeError(detail)

    model_file = run_cache_dir / spec["hfFile"]
    if not model_file.is_file() or model_file.stat().st_size <= 0:
        raise RuntimeError(f"Downloaded model file missing or empty: {model_file}")
    return model_file


def wait_for_health(
    spec: dict[str, Any],
    proc: subprocess.Popen[Any],
    log_path: Path,
    timeout_seconds: int,
    poll_interval: float = 2.0,
) -> tuple[bool, str | None]:
    health_url = spec["healthUrl"]
    fallback_url = f"{spec['baseUrl'].rstrip('/')}/models" if spec["backend"] == "custom" else None
    deadline = time.monotonic() + timeout_seconds

    while time.monotonic() < deadline:
        if _STOP_EVENT.is_set():
            return False, f"interrupted by signal {_STOP_SIGNAL_NAME or 'unknown'}"
        rc = proc.poll()
        if rc is not None:
            tail = tail_file(log_path)
            detail = f"server exited early with code {rc}"
            if tail:
                detail += f"\n{tail}"
            return False, detail

        urls_to_try = [health_url]
        if fallback_url and fallback_url not in urls_to_try:
            urls_to_try.append(fallback_url)

        for url in urls_to_try:
            try:
                req = urllib.request.Request(url, method="GET")
                with urllib.request.urlopen(req, timeout=5) as resp:
                    if resp.status == 200:
                        if spec["backend"] == "basalt":
                            raw = resp.read().decode("utf-8", errors="replace").strip()
                            if raw:
                                try:
                                    body = json.loads(raw)
                                except json.JSONDecodeError:
                                    body = None
                                if isinstance(body, dict) and "loaded" in body and body["loaded"] is not True:
                                    continue
                        return True, None
            except urllib.error.HTTPError:
                continue
            except Exception:
                continue

        _STOP_EVENT.wait(timeout=poll_interval)

    return False, f"server did not become healthy at {health_url} within {timeout_seconds}s"


def is_run_completed(run_dir: Path) -> bool:
    meta_path = run_dir / "meta.json"
    summary_path = run_dir / "eval" / "summary.json"
    if not meta_path.is_file() or not summary_path.is_file():
        return False
    try:
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        return bool(meta.get("completedAt"))
    except Exception:
        return False


def recommended_playwright_workers(hardware: dict[str, Any]) -> int:
    cpu_count = effective_cpu_count(hardware) if isinstance(hardware, dict) and hardware else int(os.cpu_count() or 4)
    if not isinstance(hardware, dict) or (
        hardware.get("effectiveCpuCount") is None
        and hardware.get("cpuCount") is None
        and hardware.get("cgroupCpuQuota") is None
    ):
        cpu_count = 4
    ram_mib = effective_ram_mib(hardware)
    if ram_mib is None:
        ram_mib = 16384
    ram_gib = max(1, ram_mib // 1024)
    cap = 16
    vram_mib = primary_gpu_vram_mib(hardware)
    # 16 GB-class cards offload MoE experts into system RAM; cap Chromium concurrency on <= 96 GiB hosts
    if vram_mib is not None and vram_mib < 24 * 1024 and ram_mib < 96 * 1024:
        cap = 6
    return max(4, min(cap, cpu_count // 2, ram_gib // 4))


def parse_basalt_server_log(log_path: Path) -> dict[str, Any] | None:
    """Extract weight placement, expert pool size, SSD spill, and AVX-512 warnings from Basalt server log."""
    if not log_path.is_file():
        return None
    try:
        text = log_path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return None
    info: dict[str, Any] = {}
    for line in text.splitlines():
        m_loaded = re.search(
            r"\[server\]\s+loaded\s+([0-9.]+)GiB\s+([0-9.]+)s\s+cuda0=([0-9.]+)GiB(?:\s+ram=([0-9.]+)GiB)?",
            line,
        )
        if m_loaded:
            info["loadedTotalGiB"] = float(m_loaded.group(1))
            info["loadSeconds"] = float(m_loaded.group(2))
            info["cuda0GiB"] = float(m_loaded.group(3))
            if m_loaded.group(4) is not None:
                info["ramGiB"] = float(m_loaded.group(4))
        m_auto = re.search(r"\[server\]\s+auto\s+.*ram-experts=([0-9.]+)GB.*pool=(\d+)", line)
        if m_auto:
            info["autoRamExpertsGB"] = float(m_auto.group(1))
            info["poolWorkers"] = int(m_auto.group(2))
        m_ssd = re.search(r"([0-9.]+)\s*GiB\s+experts on SSD", line)
        if m_ssd:
            info["ssdExpertsGiB"] = float(m_ssd.group(1))
        if "this CPU has no AVX-512" in line:
            info["cpuAvx512Warning"] = True
    return info or None


def read_basalt_totals(basalt_cfg_path: Path | None) -> dict[str, Any] | None:
    """Read Basalt's <config-stem>.totals.json and compute inference timing/throughput metrics."""
    if basalt_cfg_path is None:
        return None
    totals_path = basalt_cfg_path.with_suffix(".totals.json")
    if not totals_path.is_file():
        return None
    try:
        raw = json.loads(totals_path.read_text(encoding="utf-8"))
    except Exception:
        return None
    if not isinstance(raw, dict):
        return None
    prompt_tokens = int(raw.get("prompt") or 0)
    reused_tokens = int(raw.get("reused") or 0)
    written_tokens = int(raw.get("written") or 0)
    prompt_ms = float(raw.get("prompt_ms") or 0.0)
    decode_ms = float(raw.get("decode_ms") or 0.0)
    inference_s = (prompt_ms + decode_ms) / 1000.0
    uncached_prompt = max(0, prompt_tokens - reused_tokens)
    return {
        "requests": int(raw.get("requests") or 0),
        "promptTokens": prompt_tokens,
        "reusedTokens": reused_tokens,
        "uncachedPromptTokens": uncached_prompt,
        "writtenTokens": written_tokens,
        "promptMs": round(prompt_ms, 2),
        "decodeMs": round(decode_ms, 2),
        "inferenceSeconds": round(inference_s, 3),
        "avgPromptTokPerSec": round(uncached_prompt / (prompt_ms / 1000.0), 2) if prompt_ms > 0 else None,
        "avgDecodeTokPerSec": round(written_tokens / (decode_ms / 1000.0), 2) if decode_ms > 0 else None,
    }


def enrich_run_meta(
    run_dir: Path,
    spec: dict[str, Any],
    server_cmd: list[str],
    hardware: dict[str, Any],
    basalt_config: dict[str, Any] | None = None,
    playwright_workers: int | None = None,
    subagent_max_concurrency: int | None = None,
    basalt_placement: dict[str, Any] | None = None,
    basalt_totals: dict[str, Any] | None = None,
    phase_timings: dict[str, Any] | None = None,
) -> None:
    meta_path = run_dir / "meta.json"
    if not meta_path.is_file():
        return
    try:
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
    except Exception:
        return
    local_inf: dict[str, Any] = {
        "backend": spec["backend"],
        "hfRepo": spec.get("hfRepo"),
        "hfFile": spec.get("hfFile"),
        "modelPath": spec.get("modelPath"),
        "serverArgs": sanitize_args(server_cmd[1:] if len(server_cmd) > 1 else []),
        "basaltConfig": basalt_config,
        "hardware": hardware,
        "basaltVersion": hardware.get("basaltVersion"),
        "playwrightWorkers": playwright_workers,
        "subagentMaxConcurrency": subagent_max_concurrency,
    }
    if basalt_placement is not None:
        local_inf["basaltPlacement"] = basalt_placement
    if basalt_totals is not None:
        local_inf["basaltTotals"] = basalt_totals
    if phase_timings is not None:
        local_inf["phaseTimings"] = phase_timings
    meta["localInference"] = local_inf
    atomic_write_json(meta_path, meta)


def build_bench_command(spec: dict[str, Any], opt_dir: Path, models_path: Path, run_dir: Path) -> list[str]:
    cmd = [
        "bash",
        str(opt_dir / "bench-scripts" / "run-bench.sh"),
        "--runtime",
        "local",
        "--models",
        str(models_path),
        "--run-dir",
        str(run_dir),
        "--force",
        "--thinking",
        spec["thinking"],
        "--from",
        str(spec["fromMilestone"]),
        "--to",
        str(spec["toMilestone"]),
        "--timeout",
        str(spec["timeoutSeconds"]),
        "--idle-timeout",
        str(spec["idleTimeoutSeconds"]),
    ]
    if spec["skipRoles"]:
        cmd.append("--skip-roles")
    if spec["continueOnError"]:
        cmd.append("--continue-on-error")
    if spec["keepWork"]:
        cmd.append("--keep-work")
    return cmd


def run_suite(args: argparse.Namespace) -> int:
    suite_path = Path(args.suite).resolve()
    output_dir = Path(args.output_dir).resolve()
    cache_dir = Path(args.cache_dir).resolve()
    opt_dir = Path(args.opt_dir).resolve()
    status_path = output_dir / "suite-status.json"
    runs_root = output_dir / "runs"
    logs_root = output_dir / "logs"

    if args.env_file:
        load_env_file(Path(args.env_file))

    _, specs = load_and_validate_suite(suite_path)
    ensure_container_env(opt_dir)
    image_meta = read_image_meta(opt_dir)

    if args.dry_run:
        planned_specs = [select_single_run(specs, args.run)] if args.run is not None else specs
        plan = []
        for spec in planned_specs:
            run_dir_name = compute_run_dir_name(spec["name"], image_meta)
            run_cache_dir = cache_dir / (spec["name"] if spec["cleanupModelCache"] else "shared")
            basalt_cfg_path = logs_root / f"{spec['name']}-basalt-config.json"
            model_file = Path(spec["modelPath"]) if spec.get("modelPath") else (run_cache_dir / str(spec.get("hfFile") or ""))
            basalt_cfg = build_basalt_config(spec, model_file) if spec["backend"] == "basalt" else None
            server_cmd = build_server_command(spec, basalt_cfg_path if basalt_cfg is not None else None)
            bench_cmd = build_bench_command(
                spec,
                opt_dir,
                logs_root / f"{spec['name']}-models.json",
                runs_root / run_dir_name,
            )
            plan.append(
                {
                    "name": spec["name"],
                    "modelId": spec["modelId"],
                    "runDirName": run_dir_name,
                    "minRamGb": spec.get("minRamGb"),
                    "minDiskGb": spec.get("minDiskGb"),
                    "downloadCommands": build_download_commands(spec, run_cache_dir),
                    "basaltConfig": basalt_cfg,
                    "serverCommand": sanitize_args(server_cmd),
                    "benchCommand": bench_cmd,
                    "modelsJson": build_models_json(spec),
                    "cleanupModelCache": spec["cleanupModelCache"],
                }
            )
        print(json.dumps({"singleModelPerContainer": True, "imageMeta": image_meta, "runs": plan}, indent=2))
        return 0

    spec = select_single_run(specs, args.run)

    runs_root.mkdir(parents=True, exist_ok=True)
    logs_root.mkdir(parents=True, exist_ok=True)
    cache_dir.mkdir(parents=True, exist_ok=True)
    hardware = detect_hardware()

    entry: dict[str, Any] = {
        "name": spec["name"],
        "modelId": spec["modelId"],
        "runDirName": compute_run_dir_name(spec["name"], image_meta),
        "state": "pending",
        "startedAt": None,
        "completedAt": None,
        "benchExitCode": None,
        "error": None,
    }
    status_runs: list[dict[str, Any]] = [entry]

    suite_status: dict[str, Any] = {
        "schemaVersion": 1,
        "state": "running",
        "startedAt": utc_now(),
        "completedAt": None,
        "imageMeta": image_meta,
        "hardware": hardware,
        "doctor": None,
        "currentRun": None,
        "error": None,
        "runs": status_runs,
    }

    def save_status() -> None:
        atomic_write_json(status_path, suite_status)

    save_status()

    signal.signal(signal.SIGTERM, _signal_handler)
    signal.signal(signal.SIGINT, _signal_handler)

    if spec["backend"] == "basalt":
        doctor_ok, doctor_out = run_basalt_doctor(logs_root / "basalt-doctor.log")
        suite_status["doctor"] = {
            "ok": doctor_ok,
            "output": doctor_out[:4000],
        }
        if not doctor_ok:
            suite_status["state"] = "failed"
            suite_status["error"] = doctor_out
            suite_status["completedAt"] = utc_now()
            save_status()
            print(f"[suite] {doctor_out}", file=sys.stderr, flush=True)
            return 1
        save_status()

    failed = False
    if _STOP_EVENT.is_set():
        entry["state"] = "failed"
        entry["error"] = f"interrupted by signal {_STOP_SIGNAL_NAME or 'unknown'}"
        entry["completedAt"] = utc_now()
        failed = True
    else:
        run_dir = runs_root / entry["runDirName"]
        if args.resume and is_run_completed(run_dir):
            entry["state"] = "skipped"
            entry["completedAt"] = utc_now()
            suite_status["completedAt"] = utc_now()
            suite_status["state"] = "completed"
            save_status()
            print(f"[suite] Skipping completed run {entry['runDirName']}", flush=True)
            return 0

        suite_status["currentRun"] = spec["name"]
        entry["state"] = "downloading_and_loading"
        entry["startedAt"] = utc_now()
        save_status()

        download_log = logs_root / f"{spec['name']}-download.log"
        server_log = logs_root / f"{spec['name']}-server.log"
        bench_log = logs_root / f"{spec['name']}-bench.log"
        models_path = logs_root / f"{spec['name']}-models.json"
        basalt_cfg_path = logs_root / f"{spec['name']}-basalt-config.json"
        models_path.write_text(json.dumps(build_models_json(spec), indent=2) + "\n", encoding="utf-8")

        run_cache_dir = cache_dir / (spec["name"] if spec["cleanupModelCache"] else "shared")
        run_cache_dir.mkdir(parents=True, exist_ok=True)

        server_proc: subprocess.Popen[Any] | None = None
        bench_proc: subprocess.Popen[Any] | None = None
        basalt_cfg: dict[str, Any] | None = None
        phase_timings: dict[str, Any] = {
            "downloadStartedAt": None,
            "downloadCompletedAt": None,
            "downloadSeconds": None,
            "serverStartedAt": None,
            "serverReadyAt": None,
            "serverStartupSeconds": None,
            "benchStartedAt": None,
            "benchCompletedAt": None,
            "benchSeconds": None,
        }
        try:
            model_file_path: Path | None = None
            if spec["backend"] == "basalt":
                print(f"[suite] Preparing model for {spec['name']} ({spec.get('hfRepo') or spec.get('modelPath')})", flush=True)
                dl_t0 = time.monotonic()
                phase_timings["downloadStartedAt"] = utc_now()
                model_file_path = download_model_files(spec, run_cache_dir, download_log)
                phase_timings["downloadCompletedAt"] = utc_now()
                phase_timings["downloadSeconds"] = round(time.monotonic() - dl_t0, 2)
                basalt_cfg = build_basalt_config(spec, model_file_path, hardware=hardware)
                atomic_write_json(basalt_cfg_path, basalt_cfg)

            server_cmd = build_server_command(spec, basalt_cfg_path if basalt_cfg is not None else None)
            server_env = dict(os.environ)

            print(f"[suite] Starting server for {spec['name']}: {' '.join(sanitize_args(server_cmd))}", flush=True)
            srv_t0 = time.monotonic()
            phase_timings["serverStartedAt"] = utc_now()
            with server_log.open("w", encoding="utf-8") as srv_fh:
                server_proc = subprocess.Popen(
                    server_cmd,
                    stdout=srv_fh,
                    stderr=subprocess.STDOUT,
                    env=server_env,
                    start_new_session=True,
                )
                _register_pgid(server_proc.pid)

                healthy, health_err = wait_for_health(
                    spec,
                    server_proc,
                    server_log,
                    timeout_seconds=spec["startupTimeoutSeconds"],
                    poll_interval=args.health_poll_interval,
                )
                if not healthy:
                    entry["state"] = "failed"
                    entry["error"] = health_err
                    entry["completedAt"] = utc_now()
                    entry["phaseTimings"] = phase_timings
                    failed = True
                    save_status()
                    print(f"[suite] Server failed for {spec['name']}: {health_err}", file=sys.stderr, flush=True)
                else:
                    phase_timings["serverReadyAt"] = utc_now()
                    phase_timings["serverStartupSeconds"] = round(time.monotonic() - srv_t0, 2)
                    entry["state"] = "running"
                    entry["phaseTimings"] = phase_timings
                    save_status()
                    bench_cmd = build_bench_command(spec, opt_dir, models_path, run_dir)
                    pw_workers_str = os.environ.get("PLAYWRIGHT_WORKERS") or str(recommended_playwright_workers(hardware))
                    pw_workers_val = int(pw_workers_str) if pw_workers_str.isdigit() else None
                    subagent_conc_str = os.environ.get("HARNESS_SUBAGENT_MAX_CONCURRENCY")
                    if subagent_conc_str is None and spec["backend"] == "basalt":
                        subagent_conc_str = str(recommended_subagent_concurrency(basalt_cfg))
                    subagent_conc_val = (
                        int(subagent_conc_str)
                        if subagent_conc_str is not None and subagent_conc_str.isdigit()
                        else None
                    )
                    print(
                        f"[suite] Running benchmark for {spec['name']} -> {run_dir} "
                        f"(PLAYWRIGHT_WORKERS={pw_workers_str}, HARNESS_SUBAGENT_MAX_CONCURRENCY={subagent_conc_str or 'unset'})",
                        flush=True,
                    )
                    bench_t0 = time.monotonic()
                    phase_timings["benchStartedAt"] = utc_now()
                    with bench_log.open("w", encoding="utf-8") as bench_fh:
                        bench_env = dict(os.environ)
                        bench_env["BENCH_OPT_DIR"] = str(opt_dir)
                        bench_env["PLAYWRIGHT_WORKERS"] = pw_workers_str
                        if subagent_conc_str is not None:
                            bench_env["HARNESS_SUBAGENT_MAX_CONCURRENCY"] = subagent_conc_str
                        bench_proc = subprocess.Popen(
                            bench_cmd,
                            stdout=bench_fh,
                            stderr=subprocess.STDOUT,
                            env=bench_env,
                            start_new_session=True,
                        )
                        _register_pgid(bench_proc.pid)
                        bench_rc = bench_proc.wait()
                        _unregister_pgid(bench_proc.pid)
                        bench_proc = None
                    phase_timings["benchCompletedAt"] = utc_now()
                    phase_timings["benchSeconds"] = round(time.monotonic() - bench_t0, 2)

                    # Stop server cleanly before reading Basalt totals.json / server.log so stats are flushed
                    terminate_process_group(server_proc)
                    server_proc = None

                    basalt_placement = parse_basalt_server_log(server_log) if spec["backend"] == "basalt" else None
                    basalt_totals = read_basalt_totals(basalt_cfg_path) if spec["backend"] == "basalt" else None
                    enrich_run_meta(
                        run_dir,
                        spec,
                        server_cmd,
                        hardware,
                        basalt_config=basalt_cfg,
                        playwright_workers=pw_workers_val,
                        subagent_max_concurrency=subagent_conc_val,
                        basalt_placement=basalt_placement,
                        basalt_totals=basalt_totals,
                        phase_timings=phase_timings,
                    )
                    entry["benchExitCode"] = bench_rc
                    entry["completedAt"] = utc_now()
                    entry["phaseTimings"] = phase_timings
                    if bench_rc == 0:
                        entry["state"] = "completed"
                        print(f"[suite] Completed {spec['name']} (exit=0)", flush=True)
                    else:
                        entry["state"] = "failed"
                        entry["error"] = f"run-bench.sh exited with code {bench_rc}"
                        failed = True
                        print(f"[suite] Failed {spec['name']} (exit={bench_rc})", file=sys.stderr, flush=True)
                    save_status()
        except Exception as exc:
            entry["state"] = "failed"
            entry["error"] = str(exc)
            entry["completedAt"] = utc_now()
            failed = True
            save_status()
            print(f"[suite] Error running {spec['name']}: {exc}", file=sys.stderr, flush=True)
        finally:
            terminate_process_group(bench_proc)
            terminate_process_group(server_proc)
            if spec["cleanupModelCache"] and run_cache_dir.exists():
                shutil.rmtree(run_cache_dir, ignore_errors=True)

    suite_status["currentRun"] = None
    suite_status["completedAt"] = utc_now()
    if _STOP_EVENT.is_set():
        suite_status["state"] = "failed"
        suite_status["error"] = f"interrupted by signal {_STOP_SIGNAL_NAME or 'unknown'}"
        save_status()
        return 130
    if failed:
        suite_status["state"] = "failed"
        save_status()
        return 1
    suite_status["state"] = "completed"
    save_status()
    return 0


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Run one x-space benchmark per container using Basalt against a .basalt pack.")
    parser.add_argument("--suite", required=True, help="Path to suite JSON manifest (see vast-suite.example.json).")
    parser.add_argument("--run", default=None, help="Run name to execute from a multi-model manifest (required when manifest has >1 run).")
    parser.add_argument("--output-dir", default="/var/lib/xspace/output", help="Output root for runs/, logs/, and suite-status.json.")
    parser.add_argument("--cache-dir", default="/var/lib/xspace/cache", help="Cache root for downloaded .basalt packs.")
    parser.add_argument("--opt-dir", default=os.environ.get("BENCH_OPT_DIR", "/opt"), help="Path to baked harness assets (/opt).")
    parser.add_argument("--env-file", default=None, help="Optional KEY=VALUE secrets file (e.g. /run/xspace-suite.env).")
    parser.add_argument("--health-poll-interval", type=float, default=2.0, help="Health-check polling interval in seconds.")
    parser.add_argument("--resume", action="store_true", help="Skip the run if it already has completedAt and eval/summary.json.")
    parser.add_argument("--stop-on-error", action="store_true", help="Deprecated no-op (each container runs one model).")
    parser.add_argument("--dry-run", action="store_true", help="Validate manifest and print resolved commands without executing.")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    try:
        return run_suite(args)
    except SuiteValidationError as exc:
        print(f"Suite validation error: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
