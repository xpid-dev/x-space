#!/usr/bin/env python3
"""Local lifecycle orchestrator for running x-space benchmarks on Vast.ai.

Zero external Python dependencies (stdlib + system ssh/rsync). Rents one
dedicated Blackwell GPU instance (RTX 5060 Ti 16GB, RTX 5070 Ti 16GB,
RTX 5080 16GB, or RTX 5090 32GB) per selected run (sequentially or concurrently
across separate machines with --concurrency / --parallel) so a failure on one
run never ruins another:
  1. Validate the suite manifest locally and slice each model into a
     single-model manifest (before renting any GPU).
  2. Search Vast.ai offers and allocate an unclaimed matching GPU per model
     (honoring per-model minRamGb / minDiskGb and avoiding machine collisions).
  3. Create an instance with runtype="ssh" and a secret-free onstart script.
  4. Wait for the instance to boot and accept SSH connections.
  5. Upload the single-model suite.json and a 0600 env file (BENCH_IMAGE /
     HF_TOKEN only; VAST_API_KEY is never sent to the remote GPU).
  6. Launch run-vast-suite.py detached with nohup.
  7. Poll suite-status.json and incrementally rsync completed/failed runs into
     --output-dir (default: ./runs).
  8. Always destroy every remote instance and verify billing stopped in finally /
     SIGINT / SIGTERM (unless --keep-instance or --keep-on-error is specified).
"""

from __future__ import annotations

import argparse
import concurrent.futures
import datetime as dt
import importlib.util
import json
import os
import re
import shlex
import signal
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

DEFAULT_API_BASE = "https://console.vast.ai/api/v0"
DEFAULT_BENCH_VERSION = "v4"
REMOTE_BASE_DIR = "/var/lib/xspace"
REMOTE_SUITE_PATH = f"{REMOTE_BASE_DIR}/suite.json"
REMOTE_OUTPUT_DIR = f"{REMOTE_BASE_DIR}/output"
REMOTE_CACHE_DIR = f"{REMOTE_BASE_DIR}/cache"
REMOTE_ENV_PATH = "/run/xspace-suite.env"
REMOTE_STATUS_PATH = f"{REMOTE_OUTPUT_DIR}/suite-status.json"
REMOTE_LOG_PATH = f"{REMOTE_OUTPUT_DIR}/suite.log"
REMOTE_PID_PATH = f"{REMOTE_OUTPUT_DIR}/suite.pid"
MINIMAL_ONSTART = f"mkdir -p {REMOTE_OUTPUT_DIR} {REMOTE_CACHE_DIR}"

REQUIRED_GPU = "RTX_5090"
REQUIRED_GPU_NORM = "rtx_5090"
SUPPORTED_GPUS: dict[str, dict[str, Any]] = {
    "rtx_5060_ti": {
        "canonical": "RTX_5060_Ti",
        "label": "RTX 5060 Ti 16GB",
        "slug": "rtx5060ti",
        "queryNames": ["RTX 5060 Ti", "RTX_5060_Ti"],
        "defaultMinGpuRamGb": 15.5,
    },
    "rtx_5070": {
        "canonical": "RTX_5070",
        "label": "RTX 5070 12GB",
        "slug": "rtx5070",
        "queryNames": ["RTX 5070", "RTX_5070"],
        "defaultMinGpuRamGb": 11.5,
    },
    "rtx_5070_ti": {
        "canonical": "RTX_5070_Ti",
        "label": "RTX 5070 Ti 16GB",
        "slug": "rtx5070ti",
        "queryNames": ["RTX 5070 Ti", "RTX_5070_Ti"],
        "defaultMinGpuRamGb": 15.5,
    },
    "rtx_5080": {
        "canonical": "RTX_5080",
        "label": "RTX 5080 16GB",
        "slug": "rtx5080",
        "queryNames": ["RTX 5080", "RTX_5080"],
        "defaultMinGpuRamGb": 15.5,
    },
    "rtx_5090": {
        "canonical": "RTX_5090",
        "label": "RTX 5090 32GB",
        "slug": "rtx5090",
        "queryNames": ["RTX 5090", "RTX_5090"],
        "defaultMinGpuRamGb": 31.0,
    },
    "rtx_pro_4000": {
        "canonical": "RTX_PRO_4000",
        "label": "RTX PRO 4000 24GB",
        "slug": "rtxpro4000",
        "queryNames": ["RTX PRO 4000", "RTX_PRO_4000"],
        "defaultMinGpuRamGb": 23.0,
    },
    "rtx_pro_4000_sff": {
        "canonical": "RTX_PRO_4000_SFF",
        "label": "RTX PRO 4000 SFF 24GB",
        "slug": "rtxpro4000sff",
        "queryNames": ["RTX PRO 4000 SFF", "RTX_PRO_4000_SFF"],
        "defaultMinGpuRamGb": 23.0,
    },
    "rtx_pro_4500": {
        "canonical": "RTX_PRO_4500",
        "label": "RTX PRO 4500 32GB",
        "slug": "rtxpro4500",
        "queryNames": ["RTX PRO 4500", "RTX_PRO_4500"],
        "defaultMinGpuRamGb": 31.0,
    },
    "rtx_pro_5000": {
        "canonical": "RTX_PRO_5000",
        "label": "RTX PRO 5000 48GB+",
        "slug": "rtxpro5000",
        "queryNames": ["RTX PRO 5000", "RTX_PRO_5000"],
        "defaultMinGpuRamGb": 47.0,
    },
    "rtx_pro_6000_max_q": {
        "canonical": "RTX_PRO_6000_Max_Q",
        "label": "RTX PRO 6000 Max-Q 96GB",
        "slug": "rtxpro6000maxq",
        "queryNames": ["RTX PRO 6000 Max-Q", "RTX_PRO_6000_Max-Q"],
        "defaultMinGpuRamGb": 90.0,
    },
    "rtx_pro_6000_s": {
        "canonical": "RTX_PRO_6000_S",
        "label": "RTX PRO 6000 S 96GB",
        "slug": "rtxpro6000s",
        "queryNames": ["RTX PRO 6000 S", "RTX_PRO_6000_S"],
        "defaultMinGpuRamGb": 90.0,
    },
    "rtx_pro_6000_ws": {
        "canonical": "RTX_PRO_6000_WS",
        "label": "RTX PRO 6000 WS 96GB",
        "slug": "rtxpro6000ws",
        "queryNames": ["RTX PRO 6000 WS", "RTX_PRO_6000_WS"],
        "defaultMinGpuRamGb": 90.0,
    },
    "rtx_6000d": {
        "canonical": "RTX_6000D",
        "label": "RTX 6000D 84GB",
        "slug": "rtx6000d",
        "queryNames": ["RTX 6000D", "RTX_6000D"],
        "defaultMinGpuRamGb": 80.0,
    },
}
GPU_ALIASES: dict[str, str] = {
    "5060ti": "rtx_5060_ti",
    "5060_ti": "rtx_5060_ti",
    "rtx5060ti": "rtx_5060_ti",
    "rtx_5060ti": "rtx_5060_ti",
    "rtx_5060_ti_16gb": "rtx_5060_ti",
    "5070": "rtx_5070",
    "rtx5070": "rtx_5070",
    "rtx_5070_12gb": "rtx_5070",
    "5070ti": "rtx_5070_ti",
    "5070_ti": "rtx_5070_ti",
    "rtx5070ti": "rtx_5070_ti",
    "rtx_5070ti": "rtx_5070_ti",
    "rtx_5070_ti_16gb": "rtx_5070_ti",
    "5080": "rtx_5080",
    "rtx5080": "rtx_5080",
    "rtx_5080_16gb": "rtx_5080",
    "5090": "rtx_5090",
    "rtx5090": "rtx_5090",
    "rtx_5090_32gb": "rtx_5090",
    "pro4000": "rtx_pro_4000",
    "pro_4000": "rtx_pro_4000",
    "rtxpro4000": "rtx_pro_4000",
    "rtx_pro4000": "rtx_pro_4000",
    "rtx_pro_4000_blackwell": "rtx_pro_4000",
    "pro4000sff": "rtx_pro_4000_sff",
    "pro_4000_sff": "rtx_pro_4000_sff",
    "rtxpro4000sff": "rtx_pro_4000_sff",
    "rtx_pro_4000_blackwell_sff_edition": "rtx_pro_4000_sff",
    "pro4500": "rtx_pro_4500",
    "pro_4500": "rtx_pro_4500",
    "rtxpro4500": "rtx_pro_4500",
    "rtx_pro_4500_blackwell": "rtx_pro_4500",
    "pro5000": "rtx_pro_5000",
    "pro_5000": "rtx_pro_5000",
    "rtxpro5000": "rtx_pro_5000",
    "rtx_pro_5000_blackwell": "rtx_pro_5000",
    "pro6000maxq": "rtx_pro_6000_max_q",
    "pro6000_maxq": "rtx_pro_6000_max_q",
    "pro_6000_max_q": "rtx_pro_6000_max_q",
    "rtxpro6000maxq": "rtx_pro_6000_max_q",
    "rtx_pro_6000_maxq": "rtx_pro_6000_max_q",
    "rtx_pro_6000_blackwell_max_q_workstation_edition": "rtx_pro_6000_max_q",
    "pro6000s": "rtx_pro_6000_s",
    "pro_6000_s": "rtx_pro_6000_s",
    "rtxpro6000s": "rtx_pro_6000_s",
    "rtx_pro_6000_blackwell_server_edition": "rtx_pro_6000_s",
    "pro6000ws": "rtx_pro_6000_ws",
    "pro_6000_ws": "rtx_pro_6000_ws",
    "rtxpro6000ws": "rtx_pro_6000_ws",
    "rtx_pro_6000_blackwell_workstation_edition": "rtx_pro_6000_ws",
    "6000d": "rtx_6000d",
    "rtx6000d": "rtx_6000d",
}
DEFAULT_MIN_CUDA = 13.0
DEFAULT_MIN_DRIVER = "580.95.05"
DEFAULT_MIN_RAM_GB = 32.0
DEFAULT_EXCLUDED_COUNTRIES = ("CN",)
BUGGY_DRIVER_MIN = (615, 0, 0)
BUGGY_DRIVER_MAX_EXCL = (615, 71, 9)
DEFAULT_EST_INGRESS_GB = 35.0

TERMINAL_SUITE_STATES = {"completed", "completed_with_errors", "failed"}
SYNCABLE_RUN_STATES = {"completed", "failed"}

_REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_BENCHMARKS_COST_DIR = _REPO_ROOT / "benchmarks" / "gpu-cost"
_COST_TIER_SLUG_RE = re.compile(r"^(?:(\d+)x)?(.+)$")
_SHUTDOWN_SIGNAL: str | None = None
_SHUTDOWN_EVENT = threading.Event()
_PRINT_LOCK = threading.Lock()


def _log(message: str, *, err: bool = False) -> None:
    stream = sys.stderr if err else sys.stdout
    with _PRINT_LOCK:
        print(message, file=stream, flush=True)


def _load_suite_module() -> Any:
    suite_script = Path(__file__).resolve().parent / "run-vast-suite.py"
    spec = importlib.util.spec_from_file_location("run_vast_suite", suite_script)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Unable to load {suite_script}")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def utc_now() -> str:
    return dt.datetime.now(dt.timezone.utc).isoformat()


def default_image() -> str:
    version = DEFAULT_BENCH_VERSION
    version_file = _REPO_ROOT / "BENCH_VERSION"
    if version_file.is_file():
        text = version_file.read_text(encoding="utf-8").strip()
        if text:
            version = text
    return f"ghcr.io/xpid-dev/x-space-vast:{version}"


def normalize_gpu_name(name: str) -> str:
    return re.sub(r"[\s_-]+", "_", name.strip().lower())


def resolve_gpu_spec(gpu: str | None) -> tuple[str, dict[str, Any]]:
    """Validate and resolve a Blackwell sm_120 GPU name/alias."""
    raw = gpu or REQUIRED_GPU
    norm = normalize_gpu_name(raw)
    norm = GPU_ALIASES.get(norm, norm)
    if norm not in SUPPORTED_GPUS:
        supported = ", ".join(spec["label"] for spec in SUPPORTED_GPUS.values())
        raise ValueError(
            f"Unsupported GPU {raw!r} for Basalt (Blackwell sm_120). Supported GPUs: {supported}."
        )
    return norm, SUPPORTED_GPUS[norm]


def guess_ram_platform(cpu_name: Any, mobo_name: Any) -> str:
    """Best-effort DDR4/DDR5 platform classification from Vast.ai cpu_name and mobo_name."""
    c = str(cpu_name or "").lower()
    m = str(mobo_name or "").lower()
    both = f"{c} {m}"
    if "ddr4" in m or re.search(r"\bd4\b", m):
        return "DDR4 (mobo)"
    if "ddr5" in m or re.search(r"\bd5\b", m):
        return "DDR5 (mobo)"
    if re.search(r"epyc\s+[489]\d{3}|epyc\s+9|genoa|turin|bergamo|\bsp5\b", both):
        return "DDR5 (EPYC SP5)"
    if re.search(
        r"ryzen\s+(?:[3579]\s+)?[789]\d{3}|threadripper\s+(?:pro\s+)?[79]\d{3}|b650|x670|x870|b850|trx50|wrx90",
        both,
    ):
        return "DDR5 (AM5/sTR5)"
    if re.search(r"ultra\s+[579]\s+2\d{2}|xeon.*(?:84|64|85|65|67|69)\d{2}|z890|b860|h810", both):
        return "DDR5 (Intel)"
    if re.search(
        r"epyc\s+7|rome|milan|h12|b550|x570|x399|trx40|wrx80|xeon.*e5-|xeon.*(?:61|62|63|81|82|83)\d{2}|ryzen\s+[3579]\s+[1-5]\d{3}",
        both,
    ):
        return "DDR4 (platform)"
    if re.search(r"(?:12|13|14)th\s+gen|i[3579]-1[234]\d{3}|z690|z790|b660|b760", both):
        return "DDR4/DDR5 (LGA1700)"
    return "unknown"


def offer_effective_dph(offer: dict[str, Any], disk_gb: float) -> float | None:
    """Compute hourly GPU + requested-disk rate from Vast offer fields."""
    dph_base = offer.get("dph_base")
    storage_cost = offer.get("storage_cost")
    if dph_base is not None:
        base = float(dph_base)
        stor = float(storage_cost) * (float(disk_gb) / 730.0) if storage_cost is not None else 0.0
        return base + stor
    dph_total = offer.get("dph_total")
    return float(dph_total) if dph_total is not None else None


def parse_id_set(values: list[str] | None) -> set[int]:
    out: set[int] = set()
    for raw in values or []:
        for part in str(raw).split(","):
            s = part.strip()
            if s:
                out.add(int(s))
    return out


def offer_country_code(geolocation: Any) -> str | None:
    if geolocation is None:
        return None
    text = str(geolocation).strip()
    if not text:
        return None
    match = re.search(r"(?:^|,\s*)([A-Za-z]{2})$", text)
    return match.group(1).upper() if match else None


def parse_driver_version(raw: Any) -> tuple[int, ...] | None:
    if raw is None:
        return None
    text = str(raw).strip()
    if not text:
        return None
    match = re.search(r"(\d+(?:\.\d+)*)", text)
    if not match:
        return None
    return tuple(int(part) for part in match.group(1).split("."))


def _driver_tuple_pad(ver: tuple[int, ...], length: int = 3) -> tuple[int, ...]:
    if len(ver) >= length:
        return ver[:length]
    return ver + (0,) * (length - len(ver))


def driver_meets_basalt_requirements(raw_driver: Any, min_driver: str = DEFAULT_MIN_DRIVER) -> bool:
    """Return True if driver is missing/unparseable or satisfies R580+ and avoids buggy 615.<71.09."""
    parsed = parse_driver_version(raw_driver)
    if parsed is None:
        return True
    ver = _driver_tuple_pad(parsed, 3)
    min_parsed = parse_driver_version(min_driver)
    if min_parsed is not None and ver < _driver_tuple_pad(min_parsed, 3):
        return False
    if BUGGY_DRIVER_MIN <= ver < BUGGY_DRIVER_MAX_EXCL:
        return False
    return True


def default_ssh_key() -> str | None:
    candidate = Path.home() / ".ssh" / "id_ed25519"
    if candidate.is_file():
        return str(candidate)
    return None


def load_api_key(api_key_file: str | None) -> str:
    if api_key_file:
        path = Path(api_key_file).expanduser()
        if not path.is_file():
            raise RuntimeError(f"Vast.ai API key file not found: {path}")
        key = path.read_text(encoding="utf-8").strip()
        if not key:
            raise RuntimeError(f"Vast.ai API key file is empty: {path}")
        return key
    env_key = os.environ.get("VAST_API_KEY", "").strip()
    if env_key:
        return env_key
    for candidate in (
        Path.home() / "VAST",
        Path.home() / ".config" / "vastai" / "vast_api_key",
    ):
        if candidate.is_file():
            key = candidate.read_text(encoding="utf-8").strip()
            if key:
                return key
    raise RuntimeError(
        "Vast.ai API key not found. Save it to ~/VAST, set VAST_API_KEY, "
        "pass --api-key-file, or save it to ~/.config/vastai/vast_api_key."
    )


def load_hf_token(hf_token_file: str | None) -> tuple[str | None, str | None]:
    """Return (token, source_label) without logging or exposing the token."""
    if hf_token_file:
        path = Path(hf_token_file).expanduser()
        if not path.is_file():
            raise RuntimeError(f"Hugging Face token file not found: {path}")
        token = path.read_text(encoding="utf-8").strip()
        if not token:
            raise RuntimeError(f"Hugging Face token file is empty: {path}")
        return token, str(path)
    env_token = os.environ.get("HF_TOKEN", "").strip()
    if env_token:
        return env_token, "env:HF_TOKEN"
    default_hf = Path.home() / "HF_VAST"
    if default_hf.is_file():
        token = default_hf.read_text(encoding="utf-8").strip()
        if token:
            return token, str(default_hf)
    return None, None


def format_env_value(value: str) -> str:
    return "'" + value.replace("'", "'\"'\"'") + "'"


def build_remote_env_content(image: str, hf_token: str | None = None) -> str:
    """Build the 0600 remote env file (ONLY BENCH_IMAGE and optional HF_TOKEN)."""
    lines = [f"BENCH_IMAGE={format_env_value(image)}"]
    if hf_token:
        lines.append(f"HF_TOKEN={format_env_value(hf_token)}")
    return "\n".join(lines) + "\n"


def state_dir() -> Path:
    return _REPO_ROOT / ".tmp"


def active_state_path(instance_id: int) -> Path:
    return state_dir() / f"vast-active-{instance_id}.json"


def save_active_state(instance_id: int, data: dict[str, Any]) -> None:
    path = active_state_path(instance_id)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    os.replace(tmp, path)


def remove_active_state(instance_id: int) -> None:
    try:
        active_state_path(instance_id).unlink()
    except FileNotFoundError:
        pass


class VastAPIError(RuntimeError):
    def __init__(self, status: int, message: str) -> None:
        super().__init__(f"Vast.ai API error (HTTP {status}): {message}")
        self.status = status


def _parse_retry_after(body: str, headers: Any, fallback: float) -> float:
    try:
        parsed = json.loads(body)
        if isinstance(parsed, dict) and parsed.get("retry_after") is not None:
            return max(0.05, min(float(parsed["retry_after"]), 30.0))
    except (ValueError, TypeError):
        pass
    if headers is not None:
        header_val = headers.get("Retry-After")
        if header_val is not None:
            try:
                return max(0.05, min(float(header_val), 30.0))
            except (ValueError, TypeError):
                pass
    return max(0.05, min(fallback, 30.0))


class VastClient:
    def __init__(
        self,
        api_key: str,
        api_base: str = DEFAULT_API_BASE,
        timeout: int = 30,
        *,
        min_request_interval: float = 0.6,
        max_retries: int = 6,
        instances_cache_ttl: float = 3.0,
    ) -> None:
        self.api_key = api_key
        self.api_base = api_base.rstrip("/")
        self.timeout = timeout
        self.min_request_interval = max(0.0, float(min_request_interval))
        self.max_retries = max(0, int(max_retries))
        self.instances_cache_ttl = max(0.0, float(instances_cache_ttl))
        self._rate_lock = threading.Lock()
        self._next_request_at = 0.0
        self._instances_cache_lock = threading.Lock()
        self._instances_cache: tuple[float, list[dict[str, Any]]] | None = None

    def _pace_request(self, method: str) -> None:
        if self.min_request_interval <= 0:
            return
        with self._rate_lock:
            now = time.monotonic()
            scheduled = max(now, self._next_request_at)
            self._next_request_at = scheduled + self.min_request_interval
        delay = scheduled - now
        if delay > 0:
            if method == "DELETE":
                time.sleep(delay)
            else:
                _SHUTDOWN_EVENT.wait(timeout=delay)

    def _invalidate_instances_cache(self) -> None:
        with self._instances_cache_lock:
            self._instances_cache = None

    def _base_for_version(self, api_version: str) -> str:
        if api_version == "v1":
            if self.api_base.endswith("/api/v0"):
                return self.api_base[: -len("/api/v0")] + "/api/v1"
            return f"{self.api_base}/api/v1"
        return self.api_base

    def _request(
        self,
        method: str,
        path: str,
        payload: dict[str, Any] | None = None,
        *,
        api_version: str = "v0",
    ) -> Any:
        url = f"{self._base_for_version(api_version)}/{path.lstrip('/')}"
        data = json.dumps(payload).encode("utf-8") if payload is not None else None
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Accept": "application/json",
            "User-Agent": "x-space-vast-run/1.0",
        }
        if data is not None:
            headers["Content-Type"] = "application/json"

        for attempt in range(self.max_retries + 1):
            self._pace_request(method)
            req = urllib.request.Request(url, data=data, headers=headers, method=method)
            try:
                with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                    raw = resp.read().decode("utf-8", errors="replace")
                    return json.loads(raw) if raw.strip() else {}
            except urllib.error.HTTPError as exc:
                body = exc.read().decode("utf-8", errors="replace")[:500]
                if exc.code in (429, 502, 503, 504) and attempt < self.max_retries:
                    delay = _parse_retry_after(body, exc.headers, min(2.0 * (2 ** attempt), 30.0))
                    _log(
                        f"[vast] HTTP {exc.code} on {method} {path}; retrying in {delay:.2f}s "
                        f"({attempt + 1}/{self.max_retries})",
                        err=True,
                    )
                    if method == "DELETE":
                        time.sleep(delay)
                    elif _SHUTDOWN_EVENT.wait(timeout=delay):
                        raise InterruptedError(f"interrupted by {_SHUTDOWN_SIGNAL or 'signal'}") from None
                    continue
                raise VastAPIError(exc.code, body or exc.reason) from None
            except urllib.error.URLError as exc:
                raise RuntimeError(f"Vast.ai request failed ({method} {path}): {exc.reason}") from None

    def search_offers(
        self,
        *,
        gpu: str | None = REQUIRED_GPU,
        num_gpus: int = 1,
        min_gpus: int | None = None,
        min_gpu_ram_gb: float | None = None,
        min_vram_gb: float | None = None,
        min_ram_gb: float | None = DEFAULT_MIN_RAM_GB,
        max_dph: float | None = None,
        disk_gb: float = 120.0,
        min_cuda: float = DEFAULT_MIN_CUDA,
        min_driver: str = DEFAULT_MIN_DRIVER,
        min_inet_down: float = 200.0,
        min_reliability: float = 0.95,
        min_pcie_bw: float | None = None,
        min_cpu_cores: float | None = None,
        max_inet_down_cost: float | None = None,
        max_storage_cost: float | None = None,
        exclude_countries: tuple[str, ...] = DEFAULT_EXCLUDED_COUNTRIES,
        exclude_machine_ids: set[int] | None = None,
        exclude_host_ids: set[int] | None = None,
        verified_only: bool = True,
        limit: int = 100,
    ) -> list[dict[str, Any]]:
        gpu_norm, gpu_spec = resolve_gpu_spec(gpu)
        effective_min_gpu_ram_gb = (
            min_gpu_ram_gb if min_gpu_ram_gb is not None else float(gpu_spec["defaultMinGpuRamGb"])
        )
        query: dict[str, Any] = {
            "limit": limit,
            "type": "on-demand",
            "rentable": {"eq": True},
            "rented": {"eq": False},
            "gpu_name": {"in": list(gpu_spec["queryNames"])},
            "order": [["dph_total", "asc"]],
            "disk_space": {"gte": disk_gb},
            "cuda_max_good": {"gte": min_cuda},
            "inet_down": {"gte": min_inet_down},
            "reliability": {"gte": min_reliability},
        }
        if verified_only:
            query["verified"] = {"eq": True}
        if min_gpus is not None:
            query["num_gpus"] = {"gte": min_gpus}
        else:
            query["num_gpus"] = {"eq": num_gpus}
        if effective_min_gpu_ram_gb is not None:
            # Vast.ai /bundles expects gpu_ram in MB
            query["gpu_ram"] = {"gte": int(effective_min_gpu_ram_gb * 1000)}
        if min_ram_gb is not None:
            # Vast.ai /bundles expects cpu_ram in MB
            query["cpu_ram"] = {"gte": int(min_ram_gb * 1000)}

        resp = self._request("POST", "/bundles/", query)
        offers = resp.get("offers", []) if isinstance(resp, dict) else []

        excluded_set = {c.upper() for c in exclude_countries if c.strip()}
        excluded_machines = set(exclude_machine_ids or ())
        excluded_hosts = set(exclude_host_ids or ())
        filtered: list[dict[str, Any]] = []
        for offer in offers:
            if not isinstance(offer, dict):
                continue
            offer_gpu = normalize_gpu_name(str(offer.get("gpu_name") or ""))
            if offer_gpu != gpu_norm:
                continue
            mid = offer.get("machine_id")
            if mid is not None and int(mid) in excluded_machines:
                continue
            hid = offer.get("host_id")
            if hid is not None and int(hid) in excluded_hosts:
                continue
            if excluded_set:
                cc = offer_country_code(offer.get("geolocation"))
                if cc and cc in excluded_set:
                    continue
            count = int(offer.get("num_gpus") or 1)
            per_gpu_mb = float(offer.get("gpu_ram") or 0.0)
            total_vram_mb = per_gpu_mb * count
            if effective_min_gpu_ram_gb is not None and per_gpu_mb < effective_min_gpu_ram_gb * 1000:
                continue
            if min_vram_gb is not None and total_vram_mb < min_vram_gb * 1000:
                continue
            if min_ram_gb is not None and offer.get("cpu_ram") is not None:
                if float(offer.get("cpu_ram") or 0.0) < min_ram_gb * 1000:
                    continue
            if offer.get("cuda_max_good") is not None and float(offer.get("cuda_max_good") or 0.0) < min_cuda:
                continue
            if not driver_meets_basalt_requirements(offer.get("driver_version"), min_driver=min_driver):
                continue
            if min_pcie_bw is not None:
                pcie_bw = offer.get("pcie_bw")
                if pcie_bw is None or float(pcie_bw) < min_pcie_bw:
                    continue
            if min_cpu_cores is not None:
                eff_cores = offer.get("cpu_cores_effective")
                if eff_cores is None:
                    eff_cores = offer.get("cpu_cores")
                if eff_cores is None or float(eff_cores) < min_cpu_cores:
                    continue
            if max_inet_down_cost is not None:
                inet_down_cost = offer.get("inet_down_cost")
                if inet_down_cost is not None and float(inet_down_cost) > max_inet_down_cost:
                    continue
            if max_storage_cost is not None:
                storage_cost = offer.get("storage_cost")
                if storage_cost is not None and float(storage_cost) > max_storage_cost:
                    continue
            dph = float(offer.get("dph_total") if offer.get("dph_total") is not None else float("inf"))
            if max_dph is not None and dph > max_dph:
                continue
            filtered.append(offer)

        filtered.sort(key=lambda o: float(o.get("dph_total") if o.get("dph_total") is not None else float("inf")))
        return filtered

    def create_instance(
        self,
        *,
        offer_id: int,
        image: str,
        disk_gb: float,
        label: str,
        onstart: str = MINIMAL_ONSTART,
    ) -> dict[str, Any]:
        payload = {
            "image": image,
            "disk": disk_gb,
            "runtype": "ssh",
            "target_state": "running",
            "label": label,
            "onstart": onstart,
        }
        resp = self._request("PUT", f"/asks/{offer_id}/", payload)
        if not isinstance(resp, dict) or resp.get("new_contract") is None:
            raise RuntimeError(f"Unexpected create_instance response: {resp}")
        self._invalidate_instances_cache()
        return resp

    def list_instances(self, *, max_age: float = 0.0) -> list[dict[str, Any]]:
        if max_age > 0:
            with self._instances_cache_lock:
                if self._instances_cache is not None:
                    cached_at, cached_items = self._instances_cache
                    if (time.monotonic() - cached_at) <= max_age:
                        return list(cached_items)
        instances: list[dict[str, Any]] = []
        seen_tokens: set[str] = set()
        token: str | None = None
        for _ in range(50):
            path = "/instances/"
            if token:
                path = f"/instances/?after_token={urllib.parse.quote(token, safe='')}"
            resp = self._request("GET", path, api_version="v1")
            if isinstance(resp, dict):
                instances.extend(list(resp.get("instances") or []))
                next_token = resp.get("next_token")
                if not next_token:
                    break
                token_str = str(next_token)
                if token_str in seen_tokens:
                    break
                seen_tokens.add(token_str)
                token = token_str
            elif isinstance(resp, list):
                instances.extend(resp)
                break
            else:
                break
        with self._instances_cache_lock:
            self._instances_cache = (time.monotonic(), list(instances))
        return instances

    def get_instance(self, instance_id: int, *, max_age: float = 0.0) -> dict[str, Any] | None:
        for inst in self.list_instances(max_age=max_age):
            if int(inst.get("id", -1)) == int(instance_id):
                return inst
        if max_age > 0:
            for inst in self.list_instances(max_age=0.0):
                if int(inst.get("id", -1)) == int(instance_id):
                    return inst
        return None

    def fetch_instance_charges(
        self,
        start_epoch: float,
        end_epoch: float,
        *,
        limit: int = 500,
    ) -> list[dict[str, Any]]:
        """Fetch itemized per-instance charges from GET /api/v0/charges/ for a UTC epoch window."""
        select_filters = json.dumps({"day": {"gte": int(start_epoch), "lte": int(end_epoch)}})
        rows: list[dict[str, Any]] = []
        seen_tokens: set[str] = set()
        token: str | None = None
        for _ in range(50):
            params: dict[str, Any] = {
                "select_filters": select_filters,
                "limit": int(limit),
            }
            if token:
                params["after_token"] = token
            path = "/charges/?" + urllib.parse.urlencode(params)
            resp = self._request("GET", path, api_version="v0")
            if isinstance(resp, dict):
                rows.extend(list(resp.get("results") or []))
                next_token = resp.get("next_token")
                if not next_token:
                    break
                token_str = str(next_token)
                if token_str in seen_tokens:
                    break
                seen_tokens.add(token_str)
                token = token_str
            elif isinstance(resp, list):
                rows.extend(resp)
                break
            else:
                break
        return rows

    def destroy_instance(self, instance_id: int, retries: int = 5, verify_timeout: float = 60.0) -> bool:
        """Delete an instance and verify it disappears (or becomes unloaded) from /instances/."""
        last_err: Exception | None = None
        for attempt in range(1, retries + 1):
            try:
                self._request("DELETE", f"/instances/{instance_id}/")
                last_err = None
                break
            except VastAPIError as exc:
                if exc.status == 404:
                    last_err = None
                    break
                last_err = exc
            except Exception as exc:
                last_err = exc
            if attempt < retries:
                time.sleep(min(2.0 * attempt, 10.0))

        self._invalidate_instances_cache()
        if last_err is not None:
            _log(f"[vast] Warning: DELETE /instances/{instance_id}/ failed after {retries} attempts: {last_err}", err=True)

        deadline = time.monotonic() + verify_timeout
        while time.monotonic() < deadline:
            try:
                inst = self.get_instance(instance_id, max_age=0.0)
            except Exception as exc:
                _log(f"[vast] Warning: failed to verify instance {instance_id} removal: {exc}", err=True)
                time.sleep(5.0)
                continue
            if inst is None:
                return True
            cur_state = str(inst.get("cur_state") or "").lower()
            actual_status = str(inst.get("actual_status") or "").lower()
            if cur_state == "unloaded" or actual_status in ("destroyed", "deleted"):
                return True
            time.sleep(5.0)
        return False


class OfferAllocator:
    """Thread-safe offer allocator that avoids offer/machine collisions and supports cross-trial machine diversity."""

    def __init__(self, *, avoid_reused_machines: bool = False) -> None:
        self._lock = threading.Lock()
        self.avoid_reused_machines = avoid_reused_machines
        self.active_offer_ids: set[int] = set()
        self.failed_offer_ids: set[int] = set()
        self.active_machine_counts: dict[int, int] = {}
        self.used_machine_ids: set[int] = set()
        self.used_host_ids: set[int] = set()

    def acquire(
        self,
        client: VastClient,
        search_kwargs: dict[str, Any],
        *,
        explicit_offer_id: int | None = None,
        prefer_distinct_machines: bool = True,
        prefer_distinct_hosts: bool = False,
    ) -> dict[str, Any] | None:
        with self._lock:
            if explicit_offer_id is not None:
                if explicit_offer_id in self.active_offer_ids or explicit_offer_id in self.failed_offer_ids:
                    return None
                offer = {"id": int(explicit_offer_id), "gpu_name": "explicit", "dph_total": None}
                self.active_offer_ids.add(int(explicit_offer_id))
                return offer

            offers = client.search_offers(**search_kwargs)
            candidates: list[dict[str, Any]] = []
            for offer in offers:
                oid = offer.get("id")
                if oid is None:
                    continue
                oid_int = int(oid)
                if oid_int in self.active_offer_ids or oid_int in self.failed_offer_ids:
                    continue
                mid = offer.get("machine_id")
                if self.avoid_reused_machines and mid is not None and int(mid) in self.used_machine_ids:
                    continue
                candidates.append(offer)
            if not candidates:
                return None

            chosen: dict[str, Any] | None = None
            if prefer_distinct_hosts:
                for offer in candidates:
                    mid = offer.get("machine_id")
                    hid = offer.get("host_id")
                    mid_free = mid is None or self.active_machine_counts.get(int(mid), 0) == 0
                    hid_fresh = hid is None or int(hid) not in self.used_host_ids
                    if mid_free and hid_fresh:
                        chosen = offer
                        break
            if chosen is None and prefer_distinct_machines:
                for offer in candidates:
                    mid = offer.get("machine_id")
                    if mid is None or self.active_machine_counts.get(int(mid), 0) == 0:
                        chosen = offer
                        break
            if chosen is None:
                chosen = candidates[0]

            self.active_offer_ids.add(int(chosen["id"]))
            mid = chosen.get("machine_id")
            if mid is not None:
                mid_int = int(mid)
                self.active_machine_counts[mid_int] = self.active_machine_counts.get(mid_int, 0) + 1
                self.used_machine_ids.add(mid_int)
            hid = chosen.get("host_id")
            if hid is not None:
                self.used_host_ids.add(int(hid))
            return chosen

    def acquire_best_by_cost(
        self,
        client: VastClient,
        base_search_kwargs: dict[str, Any],
        tiers: list[dict[str, Any]],
        *,
        disk_gb: float,
        cli_min_gpu_ram_gb: float | None = None,
        prefer_distinct_machines: bool = True,
        prefer_distinct_hosts: bool = False,
    ) -> tuple[dict[str, Any], dict[str, Any]] | None:
        """Pick the unclaimed live offer with lowest predicted cost (effective_dph * normHours)."""
        with self._lock:
            scored: list[tuple[float, float, dict[str, Any], dict[str, Any]]] = []
            for tier in tiers:
                tier_spec = tier["gpuSpec"]
                tier_num_gpus = int(tier["numGpus"])
                tier_min_vram = float(tier_spec["defaultMinGpuRamGb"])
                effective_min_vram = (
                    max(float(cli_min_gpu_ram_gb), tier_min_vram)
                    if cli_min_gpu_ram_gb is not None
                    else tier_min_vram
                )
                kw = dict(base_search_kwargs)
                kw["gpu"] = tier_spec["canonical"]
                kw["num_gpus"] = tier_num_gpus
                kw["min_gpus"] = None
                kw["min_gpu_ram_gb"] = effective_min_vram
                try:
                    offers = client.search_offers(**kw)
                except Exception as exc:
                    _log(f"[vast] Warning: offer search failed for {tier_spec['label']}: {exc}", err=True)
                    continue
                norm_hours = float(tier["normHours"])
                for offer in offers:
                    oid = offer.get("id")
                    if oid is None:
                        continue
                    oid_int = int(oid)
                    if oid_int in self.active_offer_ids or oid_int in self.failed_offer_ids:
                        continue
                    mid = offer.get("machine_id")
                    if self.avoid_reused_machines and mid is not None and int(mid) in self.used_machine_ids:
                        continue
                    dph = offer_effective_dph(offer, disk_gb)
                    if dph is None:
                        dph = _opt_float(offer.get("dph_total")) or _opt_float(offer.get("dph_base"))
                    if dph is None or dph <= 0:
                        continue
                    est_cost = dph * norm_hours
                    scored.append((est_cost, norm_hours, offer, tier))

            if not scored:
                return None

            scored.sort(key=lambda item: (item[0], item[1]))
            chosen_item: tuple[float, float, dict[str, Any], dict[str, Any]] | None = None
            if prefer_distinct_hosts:
                for item in scored:
                    offer = item[2]
                    mid = offer.get("machine_id")
                    hid = offer.get("host_id")
                    mid_free = mid is None or self.active_machine_counts.get(int(mid), 0) == 0
                    hid_fresh = hid is None or int(hid) not in self.used_host_ids
                    if mid_free and hid_fresh:
                        chosen_item = item
                        break
            if chosen_item is None and prefer_distinct_machines:
                for item in scored:
                    offer = item[2]
                    mid = offer.get("machine_id")
                    if mid is None or self.active_machine_counts.get(int(mid), 0) == 0:
                        chosen_item = item
                        break
            if chosen_item is None:
                chosen_item = scored[0]

            est_cost, norm_hours, chosen, chosen_tier = chosen_item
            self.active_offer_ids.add(int(chosen["id"]))
            mid = chosen.get("machine_id")
            if mid is not None:
                mid_int = int(mid)
                self.active_machine_counts[mid_int] = self.active_machine_counts.get(mid_int, 0) + 1
                self.used_machine_ids.add(mid_int)
            hid = chosen.get("host_id")
            if hid is not None:
                self.used_host_ids.add(int(hid))
            info = {
                "slug": chosen_tier["slug"],
                "label": chosen_tier["label"],
                "gpuCanonical": chosen_tier["gpuSpec"]["canonical"],
                "numGpus": int(chosen_tier["numGpus"]),
                "normHours": round(norm_hours, 5),
                "estDphWithDisk": round(est_cost / norm_hours, 5),
                "estM1CostUsd": round(est_cost, 4),
            }
            return chosen, info

    def release(self, offer: dict[str, Any] | None, *, failed: bool = False) -> None:
        if not offer or offer.get("id") is None:
            return
        oid_int = int(offer["id"])
        mid = offer.get("machine_id")
        with self._lock:
            self.active_offer_ids.discard(oid_int)
            if failed:
                self.failed_offer_ids.add(oid_int)
            if mid is not None:
                mid_int = int(mid)
                remaining = self.active_machine_counts.get(mid_int, 0) - 1
                if remaining <= 0:
                    self.active_machine_counts.pop(mid_int, None)
                else:
                    self.active_machine_counts[mid_int] = remaining


def parse_cost_tier_slug(slug: str) -> tuple[str, dict[str, Any], int] | None:
    """Parse a gpu-cost tier slug (e.g. 'rtx5080', '2xrtx5060ti', 'rtxpro4000') into (norm, spec, num_gpus)."""
    raw = str(slug or "").strip().lower()
    if not raw:
        return None
    m = _COST_TIER_SLUG_RE.match(raw)
    if not m:
        return None
    num_gpus = int(m.group(1)) if m.group(1) else 1
    base = m.group(2)
    try:
        gpu_norm, gpu_spec = resolve_gpu_spec(base)
    except ValueError:
        return None
    return gpu_norm, gpu_spec, num_gpus


def load_cost_campaign_tiers(
    campaign: str,
    *,
    benchmarks_root: Path | None = None,
) -> list[dict[str, Any]]:
    """Load normalized runtime tiers from benchmarks/gpu-cost/<campaign>/results.json."""
    cand = Path(campaign)
    if cand.is_file():
        results_path = cand
    elif cand.is_dir() and (cand / "results.json").is_file():
        results_path = cand / "results.json"
    else:
        root = benchmarks_root or DEFAULT_BENCHMARKS_COST_DIR
        results_path = root / campaign / "results.json"
    if not results_path.is_file():
        raise FileNotFoundError(f"Cost campaign results not found: {results_path}")

    data = json.loads(results_path.read_text(encoding="utf-8"))
    pm = data.get("pricingModel") if isinstance(data, dict) else None
    ref_tokens = int((pm or {}).get("refTokens") or 600_000)
    raw_tiers = (pm or {}).get("tiers") or {}
    tiers: list[dict[str, Any]] = []
    for slug, info in raw_tiers.items():
        if not isinstance(info, dict):
            continue
        parsed = parse_cost_tier_slug(slug)
        if parsed is None:
            continue
        gpu_norm, gpu_spec, num_gpus = parsed
        eff_tps = _opt_float(info.get("meanEffInfTokPerSec"))
        non_inf_s = _opt_float(info.get("meanNonInferenceSeconds"))
        if eff_tps and eff_tps > 0 and non_inf_s is not None:
            norm_hours = (ref_tokens / eff_tps + non_inf_s) / 3600.0
        else:
            norm_hours = _opt_float(info.get("normHours"))
        if norm_hours is None or norm_hours <= 0:
            continue
        tiers.append({
            "slug": str(slug),
            "label": str(info.get("gpu") or gpu_spec["label"]),
            "gpuNorm": gpu_norm,
            "gpuSpec": gpu_spec,
            "numGpus": num_gpus,
            "normHours": float(norm_hours),
        })
    return tiers


def inject_split_server_args(single_manifest_text: str, num_gpus: int) -> str:
    """Append --gpu 0,1,... --gpu-mode split to a single-run manifest when num_gpus > 1."""
    if num_gpus <= 1:
        return single_manifest_text
    manifest = json.loads(single_manifest_text)
    runs = manifest.get("runs")
    if not isinstance(runs, list) or not runs or not isinstance(runs[0], dict):
        return single_manifest_text
    run_entry = runs[0]
    existing = list(run_entry.get("extraServerArgs") or [])
    if "--gpu-mode" not in existing:
        gpu_list = ",".join(str(i) for i in range(num_gpus))
        existing.extend(["--gpu", gpu_list, "--gpu-mode", "split"])
        run_entry["extraServerArgs"] = existing
    return json.dumps(manifest, indent=2) + "\n"


def effective_host_requirements(args: argparse.Namespace, spec: dict[str, Any]) -> tuple[float | None, float]:
    """Compute (min_ram_gb, disk_gb) combining CLI flags and per-model manifest requirements."""
    cli_ram = float(args.min_ram) if args.min_ram is not None else None
    spec_ram = float(spec["minRamGb"]) if spec.get("minRamGb") is not None else None
    if cli_ram is not None and spec_ram is not None:
        min_ram: float | None = max(cli_ram, spec_ram)
    else:
        min_ram = spec_ram if spec_ram is not None else cli_ram

    disk = float(args.disk)
    if spec.get("minDiskGb") is not None:
        disk = max(disk, float(spec["minDiskGb"]))
    return min_ram, disk


def _combine_opt_max(cli_val: float | None, spec_val: Any) -> float | None:
    s_val = float(spec_val) if spec_val is not None else None
    if cli_val is not None and s_val is not None:
        return max(float(cli_val), s_val)
    return s_val if s_val is not None else (float(cli_val) if cli_val is not None else None)


def _combine_opt_min(cli_val: float | None, spec_val: Any) -> float | None:
    s_val = float(spec_val) if spec_val is not None else None
    if cli_val is not None and s_val is not None:
        return min(float(cli_val), s_val)
    return s_val if s_val is not None else (float(cli_val) if cli_val is not None else None)


def _search_kwargs_for_requirements(
    args: argparse.Namespace,
    *,
    min_ram_gb: float | None,
    disk_gb: float,
    spec: dict[str, Any] | None = None,
) -> dict[str, Any]:
    spec = spec or {}
    exclude_countries = tuple(c.strip().upper() for c in (args.exclude_country or "").split(",") if c.strip())
    gpu = spec.get("gpu") or args.gpu
    return {
        "gpu": gpu,
        "num_gpus": int(spec["numGpus"]) if spec.get("numGpus") is not None else args.num_gpus,
        "min_gpus": args.min_gpus,
        "min_gpu_ram_gb": _combine_opt_max(getattr(args, "min_gpu_ram", None), spec.get("minGpuRamGb")),
        "min_vram_gb": args.min_vram,
        "min_ram_gb": min_ram_gb,
        "max_dph": args.max_dph,
        "disk_gb": disk_gb,
        "min_cuda": args.min_cuda,
        "min_driver": args.min_driver,
        "min_inet_down": args.min_inet_down,
        "min_reliability": args.min_reliability,
        "min_pcie_bw": _combine_opt_max(getattr(args, "min_pcie_bw", None), spec.get("minPcieBw")),
        "min_cpu_cores": _combine_opt_max(getattr(args, "min_cpu_cores", None), spec.get("minCpuCores")),
        "max_inet_down_cost": _combine_opt_min(getattr(args, "max_inet_down_cost", None), spec.get("maxInetDownCost")),
        "max_storage_cost": _combine_opt_min(getattr(args, "max_storage_cost", None), spec.get("maxStorageCost")),
        "exclude_countries": exclude_countries,
        "exclude_machine_ids": parse_id_set(getattr(args, "exclude_machine", None)),
        "exclude_host_ids": parse_id_set(getattr(args, "exclude_host", None)),
        "verified_only": not args.unverified,
        "limit": args.limit,
    }


class RemoteRunner:
    def __init__(self, host: str, port: int, ssh_key: str | None = None, user: str = "root") -> None:
        self.host = host
        self.port = int(port)
        self.ssh_key = ssh_key
        self.user = user

    def _ssh_opts(self) -> list[str]:
        opts = [
            "-o", "StrictHostKeyChecking=no",
            "-o", "UserKnownHostsFile=/dev/null",
            "-o", "BatchMode=yes",
            "-o", "ConnectTimeout=15",
            "-o", "ServerAliveInterval=30",
            "-o", "ServerAliveCountMax=3",
            "-p", str(self.port),
        ]
        if self.ssh_key:
            opts.extend(["-i", str(Path(self.ssh_key).expanduser())])
        return opts

    def _rsync_ssh_cmd(self) -> str:
        parts = ["ssh"] + self._ssh_opts()
        return " ".join(shlex.quote(p) for p in parts)

    def ssh(
        self,
        command: str,
        *,
        input_data: str | None = None,
        timeout: int = 60,
        check: bool = True,
    ) -> subprocess.CompletedProcess[str]:
        cmd = ["ssh"] + self._ssh_opts() + [f"{self.user}@{self.host}", command]
        proc = subprocess.run(
            cmd,
            input=input_data,
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
        )
        if check and proc.returncode != 0:
            raise RuntimeError(
                f"SSH command failed (exit {proc.returncode}): {proc.stderr.strip() or proc.stdout.strip()}"
            )
        return proc

    def wait_ready(self, timeout_seconds: int = 120) -> None:
        deadline = time.monotonic() + timeout_seconds
        last_err = ""
        while time.monotonic() < deadline:
            if _SHUTDOWN_EVENT.is_set() or _SHUTDOWN_SIGNAL is not None:
                raise InterruptedError(f"interrupted by {_SHUTDOWN_SIGNAL or 'signal'}")
            try:
                proc = self.ssh("echo xspace-ssh-ok", timeout=20, check=False)
                if proc.returncode == 0 and "xspace-ssh-ok" in proc.stdout:
                    return
                last_err = (proc.stderr or proc.stdout).strip()
            except Exception as exc:
                last_err = str(exc)
            _SHUTDOWN_EVENT.wait(timeout=5)
        raise RuntimeError(f"SSH did not become ready at {self.user}@{self.host}:{self.port} within {timeout_seconds}s: {last_err}")

    def upload_suite_and_env(self, suite_text: str, env_text: str) -> None:
        self.ssh(f"mkdir -p {shlex.quote(REMOTE_OUTPUT_DIR)} {shlex.quote(REMOTE_CACHE_DIR)}", timeout=30)
        self.ssh(f"cat > {shlex.quote(REMOTE_SUITE_PATH)}", input_data=suite_text, timeout=60)
        self.ssh(
            f"umask 077 && cat > {shlex.quote(REMOTE_ENV_PATH)} && chmod 0600 {shlex.quote(REMOTE_ENV_PATH)}",
            input_data=env_text,
            timeout=30,
        )

    def start_detached_suite(self, *, resume: bool = False, stop_on_error: bool = False) -> None:
        suite_cmd = [
            "python3",
            "/opt/bench-scripts/run-vast-suite.py",
            "--suite", REMOTE_SUITE_PATH,
            "--output-dir", REMOTE_OUTPUT_DIR,
            "--cache-dir", REMOTE_CACHE_DIR,
            "--env-file", REMOTE_ENV_PATH,
        ]
        if resume:
            suite_cmd.append("--resume")
        if stop_on_error:
            suite_cmd.append("--stop-on-error")
        quoted = " ".join(shlex.quote(p) for p in suite_cmd)
        remote_script = (
            "[ -f /etc/profile.d/xspace-env.sh ] && . /etc/profile.d/xspace-env.sh; "
            f"nohup {quoted} </dev/null >{shlex.quote(REMOTE_LOG_PATH)} 2>&1 & "
            f"echo $! > {shlex.quote(REMOTE_PID_PATH)}; "
            f"cat {shlex.quote(REMOTE_PID_PATH)}"
        )
        self.ssh(remote_script, timeout=30)

    def fetch_status(self) -> tuple[dict[str, Any] | None, bool]:
        """Return (parsed suite-status.json or None, remote suite pid alive bool)."""
        cmd = (
            f"alive=0; "
            f"if [ -f {shlex.quote(REMOTE_PID_PATH)} ]; then "
            f"  pid=$(cat {shlex.quote(REMOTE_PID_PATH)} 2>/dev/null || true); "
            f"  if [ -n \"$pid\" ] && kill -0 \"$pid\" 2>/dev/null; then alive=1; fi; "
            f"fi; "
            f"printf '%s\\n' \"__XSPACE_ALIVE__=$alive\"; "
            f"if [ -f {shlex.quote(REMOTE_STATUS_PATH)} ]; then cat {shlex.quote(REMOTE_STATUS_PATH)}; fi"
        )
        proc = self.ssh(cmd, timeout=30, check=True)
        lines = proc.stdout.splitlines()
        alive = False
        json_lines: list[str] = []
        for line in lines:
            if line.startswith("__XSPACE_ALIVE__="):
                alive = line.split("=", 1)[1].strip() == "1"
            else:
                json_lines.append(line)
        raw_json = "\n".join(json_lines).strip()
        if not raw_json:
            return None, alive
        try:
            data = json.loads(raw_json)
            return (data if isinstance(data, dict) else None), alive
        except json.JSONDecodeError:
            return None, alive

    def rsync_dir(self, remote_path: str, local_path: Path, timeout: int = 1800) -> bool:
        local_path.mkdir(parents=True, exist_ok=True)
        src = f"{self.user}@{self.host}:{remote_path.rstrip('/')}/"
        dst = f"{str(local_path).rstrip('/')}/"
        cmd = ["rsync", "-az", "--partial", "-e", self._rsync_ssh_cmd(), src, dst]
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, check=False)
        if proc.returncode != 0:
            _log(
                f"[vast] Warning: rsync {src} -> {dst} failed (exit {proc.returncode}): {proc.stderr.strip()}",
                err=True,
            )
            return False
        return True

    def fetch_remote_log_tail(self, lines: int = 40) -> str:
        proc = self.ssh(f"tail -n {lines} {shlex.quote(REMOTE_LOG_PATH)} 2>/dev/null || true", timeout=20, check=False)
        return proc.stdout.strip()


def print_offers_table(offers: list[dict[str, Any]]) -> None:
    if not offers:
        print("No matching Vast.ai offers found.")
        return
    header = (
        f"{'ID':>10}  {'GPU':<12}  {'#':>2}  {'VRAM':>6}  {'RAM':>5}  {'$/hr':>7}  "
        f"{'Disk':>6}  {'PCIe':>7}  {'Down':>7}  {'CUDA':>5}  {'Driver':<10}  {'Rel':>5}  {'Loc'}"
    )
    print(header)
    print("-" * len(header))
    for o in offers:
        count = int(o.get("num_gpus") or 1)
        vram_gb = (float(o.get("gpu_ram") or 0.0) * count) / 1000.0
        ram_gb = float(o.get("cpu_ram") or 0.0) / 1000.0 if o.get("cpu_ram") is not None else 0.0
        dph = float(o.get("dph_total") or 0.0)
        disk = float(o.get("disk_space") or 0.0)
        pcie_bw = o.get("pcie_bw")
        pcie_str = f"{float(pcie_bw):>5.1f}G" if pcie_bw is not None else "    -"
        down = float(o.get("inet_down") or 0.0)
        cuda = float(o.get("cuda_max_good") or 0.0)
        driver = str(o.get("driver_version") or "-")[:10]
        rel = float(o.get("reliability") or 0.0)
        loc = str(o.get("geolocation") or o.get("country") or "")
        print(
            f"{int(o.get('id', 0)):>10}  {str(o.get('gpu_name') or ''):<12}  {count:>2}  "
            f"{vram_gb:>5.0f}G  {ram_gb:>4.0f}G  ${dph:>6.3f}  {disk:>5.0f}G  {pcie_str:>7}  {down:>6.0f}M  "
            f"{cuda:>5.1f}  {driver:<10}  {rel:>5.3f}  {loc}"
        )


def _install_signal_handlers() -> None:
    def handler(signum: int, _frame: Any) -> None:
        global _SHUTDOWN_SIGNAL
        try:
            _SHUTDOWN_SIGNAL = signal.Signals(signum).name
        except ValueError:
            _SHUTDOWN_SIGNAL = str(signum)
        _SHUTDOWN_EVENT.set()
        _log(f"\n[vast] Caught {_SHUTDOWN_SIGNAL}; cleaning up remote instance(s)...", err=True)

    signal.signal(signal.SIGINT, handler)
    signal.signal(signal.SIGTERM, handler)


def wait_for_instance_ssh(
    client: VastClient,
    instance_id: int,
    boot_timeout: int,
    *,
    poll_interval: float = 10.0,
    log_prefix: str = "[vast]",
) -> tuple[str, int, dict[str, Any]]:
    deadline = time.monotonic() + boot_timeout
    last_status = "unknown"
    while time.monotonic() < deadline:
        if _SHUTDOWN_EVENT.is_set() or _SHUTDOWN_SIGNAL is not None:
            raise InterruptedError(f"interrupted by {_SHUTDOWN_SIGNAL or 'signal'}")
        try:
            inst = client.get_instance(instance_id, max_age=client.instances_cache_ttl)
        except VastAPIError as exc:
            if exc.status == 429 or exc.status >= 500:
                _log(f"{log_prefix} Transient Vast API error polling instance {instance_id}: {exc}", err=True)
                _SHUTDOWN_EVENT.wait(timeout=min(poll_interval, 5.0))
                continue
            raise
        except RuntimeError as exc:
            if "Vast.ai request failed" in str(exc):
                _log(f"{log_prefix} Transient network error polling instance {instance_id}: {exc}", err=True)
                _SHUTDOWN_EVENT.wait(timeout=min(poll_interval, 5.0))
                continue
            raise
        if inst is None:
            raise RuntimeError(f"Instance {instance_id} disappeared during boot")
        actual_status = str(inst.get("actual_status") or "").lower()
        status_msg = str(inst.get("status_msg") or "")
        if actual_status != last_status:
            _log(f"{log_prefix} Instance {instance_id} status: {actual_status or 'provisioning'} {status_msg}".strip())
            last_status = actual_status
        if actual_status == "exited":
            raise RuntimeError(f"Instance {instance_id} exited during startup: {status_msg}")
        ssh_host = inst.get("ssh_host")
        ssh_port = inst.get("ssh_port")
        if actual_status == "running" and ssh_host and ssh_port:
            return str(ssh_host), int(ssh_port), inst
        _SHUTDOWN_EVENT.wait(timeout=poll_interval)
    raise RuntimeError(f"Instance {instance_id} did not reach running+SSH state within {boot_timeout}s (last={last_status})")


def poll_and_sync_suite(
    remote: RemoteRunner,
    output_dir: Path,
    instance_id: int,
    *,
    poll_interval: int = 30,
    ssh_grace_seconds: int = 300,
    max_hours: float | None = None,
    log_prefix: str = "[vast]",
) -> tuple[str, list[str], dict[str, Any] | None]:
    """Poll suite-status.json, incrementally rsync finished runs, and return (state, synced_runs, status)."""
    synced: set[str] = set()
    last_summary = ""
    last_ssh_ok = time.monotonic()
    start_time = time.monotonic()
    max_seconds = max_hours * 3600.0 if max_hours is not None else None
    final_state = "failed"
    last_status: dict[str, Any] | None = None

    while True:
        if _SHUTDOWN_EVENT.is_set() or _SHUTDOWN_SIGNAL is not None:
            final_state = "interrupted"
            break
        if max_seconds is not None and (time.monotonic() - start_time) >= max_seconds:
            _log(f"{log_prefix} Reached --max-hours ({max_hours}); stopping polling and syncing partial results.", err=True)
            final_state = "max_hours_exceeded"
            break

        try:
            status, alive = remote.fetch_status()
            last_ssh_ok = time.monotonic()
        except Exception as exc:
            elapsed_down = time.monotonic() - last_ssh_ok
            _log(f"{log_prefix} Transient SSH error ({elapsed_down:.0f}s/{ssh_grace_seconds}s): {exc}", err=True)
            if elapsed_down >= ssh_grace_seconds:
                final_state = "ssh_lost"
                break
            _SHUTDOWN_EVENT.wait(timeout=min(poll_interval, 10))
            continue

        if status is not None:
            last_status = status
            runs = status.get("runs") or []
            states = [f"{r.get('name')}={r.get('state')}" for r in runs]
            summary = f"suite={status.get('state')} | " + ", ".join(states)
            if summary != last_summary:
                _log(f"{log_prefix} {summary}")
                last_summary = summary

            for r in runs:
                run_dir_name = r.get("runDirName")
                if not run_dir_name or run_dir_name in synced:
                    continue
                if r.get("state") in SYNCABLE_RUN_STATES:
                    _log(f"{log_prefix} Incrementally syncing {run_dir_name} -> {output_dir / run_dir_name}")
                    if remote.rsync_dir(f"{REMOTE_OUTPUT_DIR}/runs/{run_dir_name}", output_dir / run_dir_name):
                        synced.add(run_dir_name)

            suite_state = str(status.get("state") or "")
            if suite_state in TERMINAL_SUITE_STATES:
                final_state = suite_state
                break

        if not alive and status is not None:
            suite_state = str(status.get("state") or "failed")
            if suite_state not in TERMINAL_SUITE_STATES:
                tail = remote.fetch_remote_log_tail()
                _log(f"{log_prefix} Remote process exited unexpectedly (state={suite_state}).\n{tail}", err=True)
                final_state = "failed"
            else:
                final_state = suite_state
            break

        if not alive and status is None and (time.monotonic() - start_time) > 15:
            tail = remote.fetch_remote_log_tail()
            _log(f"{log_prefix} Remote process is not running and wrote no status.\n{tail}", err=True)
            final_state = "failed"
            break

        _SHUTDOWN_EVENT.wait(timeout=poll_interval)

    # Final sync of all run dirs and remote suite metadata/logs (outside runs/)
    try:
        meta_dest = state_dir() / "vast-runs" / str(instance_id)
        meta_dest.mkdir(parents=True, exist_ok=True)
        remote.rsync_dir(f"{REMOTE_OUTPUT_DIR}/logs", meta_dest / "logs", timeout=300)
        proc = remote.ssh(f"cat {shlex.quote(REMOTE_STATUS_PATH)} 2>/dev/null || true", timeout=30, check=False)
        if proc.stdout.strip():
            (meta_dest / "suite-status.json").write_text(proc.stdout, encoding="utf-8")
        proc_log = remote.ssh(f"cat {shlex.quote(REMOTE_LOG_PATH)} 2>/dev/null || true", timeout=30, check=False)
        if proc_log.stdout:
            (meta_dest / "suite.log").write_text(proc_log.stdout, encoding="utf-8")

        if last_status is not None:
            for r in last_status.get("runs") or []:
                run_dir_name = r.get("runDirName")
                if not run_dir_name or run_dir_name in synced:
                    continue
                if r.get("state") in SYNCABLE_RUN_STATES or r.get("state") == "running":
                    if remote.rsync_dir(f"{REMOTE_OUTPUT_DIR}/runs/{run_dir_name}", output_dir / run_dir_name):
                        synced.add(run_dir_name)
    except Exception as exc:
        _log(f"{log_prefix} Warning: final artifact sync encountered error: {exc}", err=True)

    return final_state, sorted(synced), last_status


def teardown_instance(
    client: VastClient,
    instance_id: int,
    *,
    keep: bool,
    start_epoch: float,
    dph_total: float | None,
    synced_runs: list[str],
    output_dir: Path,
    log_prefix: str = "[vast]",
) -> None:
    elapsed_hours = max(0.0, (time.time() - start_epoch) / 3600.0)
    est_cost = elapsed_hours * dph_total if dph_total is not None else None
    if keep:
        _log(f"{log_prefix} Keeping instance {instance_id} running (--keep-instance/--keep-on-error). Billing continues!")
        _log(f"{log_prefix} Destroy later with: python3 scripts/vast-run.py destroy --instance {instance_id}")
        return

    _log(f"{log_prefix} Destroying instance {instance_id}...")
    verified = client.destroy_instance(instance_id)
    if verified:
        remove_active_state(instance_id)
        _log(f"{log_prefix} Billing stopped: instance {instance_id} destroyed and verified absent.")
    else:
        _log(
            f"{log_prefix} WARNING: Could not verify destruction of instance {instance_id}! "
            f"Check immediately: python3 scripts/vast-run.py status",
            err=True,
        )
    cost_str = f" | est. spend: ${est_cost:.3f}" if est_cost is not None else ""
    _log(f"{log_prefix} Elapsed: {elapsed_hours:.2f}h{cost_str}")
    if synced_runs:
        _log(f"{log_prefix} Downloaded runs in {output_dir}: {', '.join(synced_runs)}")


def add_search_args(parser: argparse.ArgumentParser) -> None:
    supported_str = ", ".join(spec["canonical"] for spec in SUPPORTED_GPUS.values())
    parser.add_argument("--gpu", default=REQUIRED_GPU, help=f"Blackwell GPU model ({supported_str}; default: {REQUIRED_GPU}).")
    parser.add_argument("--num-gpus", type=int, default=1, help="Exact GPU count (default: 1).")
    parser.add_argument("--min-gpus", type=int, default=None, help="Minimum GPU count (overrides --num-gpus).")
    parser.add_argument("--min-gpu-ram", type=float, default=None, help="Minimum VRAM per GPU in GB (defaults to GPU tier minimum).")
    parser.add_argument("--min-vram", type=float, default=None, help="Minimum total VRAM across all GPUs in GB.")
    parser.add_argument("--min-ram", type=float, default=DEFAULT_MIN_RAM_GB, help=f"Minimum host system RAM in GB (default: {int(DEFAULT_MIN_RAM_GB)}).")
    parser.add_argument("--max-dph", type=float, default=None, help="Maximum total $/hr (client-side filter).")
    parser.add_argument("--disk", type=float, default=120.0, help="Required disk space in GB (default: 120).")
    parser.add_argument("--min-cuda", type=float, default=DEFAULT_MIN_CUDA, help=f"Minimum supported CUDA version (default: {DEFAULT_MIN_CUDA}).")
    parser.add_argument("--min-driver", default=DEFAULT_MIN_DRIVER, help=f"Minimum NVIDIA driver version (default: {DEFAULT_MIN_DRIVER}).")
    parser.add_argument("--min-inet-down", type=float, default=200.0, help="Minimum download Mbps (default: 200).")
    parser.add_argument("--min-reliability", type=float, default=0.95, help="Minimum host reliability 0..1 (default: 0.95).")
    parser.add_argument("--min-pcie-bw", type=float, default=None, help="Minimum PCIe bandwidth in GB/s (client-side filter).")
    parser.add_argument("--min-cpu-cores", type=float, default=None, help="Minimum effective CPU cores (client-side filter).")
    parser.add_argument("--max-inet-down-cost", type=float, default=None, help="Maximum download bandwidth cost in $/GB.")
    parser.add_argument("--max-storage-cost", type=float, default=None, help="Maximum storage cost in $/GB/month.")
    parser.add_argument("--exclude-country", default=",".join(DEFAULT_EXCLUDED_COUNTRIES), help="Comma-separated 2-letter country codes to exclude (default: CN; pass '' to disable).")
    parser.add_argument("--exclude-machine", action="append", default=None, help="Vast machine_id(s) to exclude (repeatable or comma-separated).")
    parser.add_argument("--exclude-host", action="append", default=None, help="Vast host_id(s) to exclude (repeatable or comma-separated).")
    parser.add_argument("--unverified", action="store_true", help="Include unverified Vast.ai hosts.")
    parser.add_argument("--limit", type=int, default=100, help="Maximum offers fetched from API (default: 100).")


def cmd_search(args: argparse.Namespace) -> int:
    api_key = load_api_key(args.api_key_file)
    client = VastClient(api_key, args.api_base)
    exclude_countries = tuple(c.strip().upper() for c in (args.exclude_country or "").split(",") if c.strip())
    offers = client.search_offers(
        gpu=args.gpu,
        num_gpus=args.num_gpus,
        min_gpus=args.min_gpus,
        min_gpu_ram_gb=args.min_gpu_ram,
        min_vram_gb=args.min_vram,
        min_ram_gb=args.min_ram,
        max_dph=args.max_dph,
        disk_gb=args.disk,
        min_cuda=args.min_cuda,
        min_driver=args.min_driver,
        min_inet_down=args.min_inet_down,
        min_reliability=args.min_reliability,
        min_pcie_bw=args.min_pcie_bw,
        min_cpu_cores=args.min_cpu_cores,
        max_inet_down_cost=args.max_inet_down_cost,
        max_storage_cost=args.max_storage_cost,
        exclude_countries=exclude_countries,
        exclude_machine_ids=parse_id_set(args.exclude_machine),
        exclude_host_ids=parse_id_set(args.exclude_host),
        verified_only=not args.unverified,
        limit=args.limit,
    )
    print_offers_table(offers[: args.top])
    return 0


def cmd_status(args: argparse.Namespace) -> int:
    api_key = load_api_key(args.api_key_file)
    client = VastClient(api_key, args.api_base)
    instances = client.list_instances()
    if not instances:
        print("No active Vast.ai instances.")
        return 0
    header = f"{'ID':>10}  {'Label':<24}  {'Status':<12}  {'GPU':<16}  {'SSH':<28}  {'$/hr':>7}"
    print(header)
    print("-" * len(header))
    for inst in instances:
        ssh = f"{inst.get('ssh_host') or '-'}:{inst.get('ssh_port') or '-'}"
        dph = float(inst.get("dph_total") or 0.0)
        print(
            f"{int(inst.get('id', 0)):>10}  {str(inst.get('label') or '')[:24]:<24}  "
            f"{str(inst.get('actual_status') or inst.get('cur_state') or ''):<12}  "
            f"{str(inst.get('gpu_name') or '')[:16]:<16}  {ssh:<28}  ${dph:>6.3f}"
        )
    return 0


def cmd_destroy(args: argparse.Namespace) -> int:
    api_key = load_api_key(args.api_key_file)
    client = VastClient(api_key, args.api_base)
    verified = client.destroy_instance(args.instance)
    if verified:
        remove_active_state(args.instance)
        print(f"[vast] Billing stopped: instance {args.instance} destroyed and verified absent.")
        return 0
    print(f"[vast] WARNING: Could not verify destruction of instance {args.instance}.", file=sys.stderr)
    return 1


def _opt_float(val: Any) -> float | None:
    if val is None or isinstance(val, bool):
        return None
    try:
        return float(val)
    except (ValueError, TypeError):
        return None


def _opt_int(val: Any) -> int | None:
    if val is None or isinstance(val, bool):
        return None
    try:
        return int(val)
    except (ValueError, TypeError):
        return None


_GB_DESC_RE = re.compile(r"([0-9]+(?:\.[0-9]+)?)\s*GB\b", re.IGNORECASE)


def parse_instance_charge_summary(
    charge_rows: list[dict[str, Any]],
    instance_id: int,
    *,
    fetched_at: str | None = None,
) -> dict[str, Any] | None:
    """Aggregate Vast.ai /api/v0/charges/ rows matching a single instance ID."""
    target = f"instance-{int(instance_id)}"
    total_usd = 0.0
    gpu_usd = 0.0
    disk_usd = 0.0
    bwd_usd = 0.0
    bwu_usd = 0.0
    other_usd = 0.0
    download_gb = 0.0
    upload_gb = 0.0
    has_download_gb = False
    has_upload_gb = False
    matched_rows = 0

    for row in charge_rows:
        if not isinstance(row, dict):
            continue
        if str(row.get("source") or "") != target:
            continue
        matched_rows += 1
        total_usd += _opt_float(row.get("amount")) or 0.0
        for item in row.get("items") or []:
            if not isinstance(item, dict):
                continue
            itype = str(item.get("type") or "").strip().lower()
            amt = _opt_float(item.get("amount")) or 0.0
            desc = str(item.get("description") or "")
            if itype == "gpu":
                gpu_usd += amt
            elif itype == "disk":
                disk_usd += amt
            elif itype == "bwd":
                bwd_usd += amt
                match = _GB_DESC_RE.search(desc)
                if match:
                    download_gb += float(match.group(1))
                    has_download_gb = True
            elif itype == "bwu":
                bwu_usd += amt
                match = _GB_DESC_RE.search(desc)
                if match:
                    upload_gb += float(match.group(1))
                    has_upload_gb = True
            else:
                other_usd += amt

    if matched_rows == 0:
        return None

    return {
        "instanceId": int(instance_id),
        "fetchedAt": fetched_at or utc_now(),
        "totalUsd": round(total_usd, 5),
        "gpuUsd": round(gpu_usd, 5),
        "diskUsd": round(disk_usd, 5),
        "downloadUsd": round(bwd_usd, 5),
        "uploadUsd": round(bwu_usd, 5),
        "otherUsd": round(other_usd, 5),
        "downloadGb": round(download_gb, 3) if has_download_gb else None,
        "uploadGb": round(upload_gb, 3) if has_upload_gb else None,
        "chargeRows": matched_rows,
    }


def _parse_iso_epoch(ts: str | None) -> float | None:
    if not ts or not isinstance(ts, str):
        return None
    try:
        raw = ts[:-1] + "+00:00" if ts.endswith("Z") else ts
        parsed = dt.datetime.fromisoformat(raw)
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=dt.timezone.utc)
        return parsed.timestamp()
    except ValueError:
        return None


def _write_json_atomic(path: Path, payload: dict[str, Any]) -> None:
    tmp_path = path.with_suffix(".tmp")
    tmp_path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    os.replace(tmp_path, path)


def build_vast_meta_record(
    *,
    instance_id: int,
    offer: dict[str, Any],
    instance_info: dict[str, Any] | None,
    requested_gpu: str,
    label: str,
    disk_gb: float,
    created_at: str,
    ssh_ready_at: str | None,
    destroyed_at: str | None,
    total_wall_seconds: float,
    boot_and_ssh_seconds: float | None,
    run_meta: dict[str, Any] | None = None,
    est_ingress_gb: float = DEFAULT_EST_INGRESS_GB,
    actual_charges: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Assemble full Vast.ai hardware, pricing, timing, and cost metrics for a synced run."""
    src = dict(offer)
    if isinstance(instance_info, dict):
        for k, v in instance_info.items():
            if v is not None and src.get(k) is None:
                src[k] = v

    dph_base = _opt_float(src.get("dph_base"))
    dph_total_offer = _opt_float(src.get("dph_total"))
    if dph_base is None:
        dph_base = dph_total_offer
    storage_cost = _opt_float(src.get("storage_cost"))
    effective_dph = offer_effective_dph(src, disk_gb)
    if effective_dph is None:
        effective_dph = dph_total_offer or dph_base
    inet_down_cost = _opt_float(src.get("inet_down_cost"))
    inet_up_cost = _opt_float(src.get("inet_up_cost"))

    milestones = (run_meta or {}).get("milestones") if isinstance(run_meta, dict) else {}
    m1_duration: float | None = None
    if isinstance(milestones, dict) and isinstance(milestones.get("m1"), dict):
        m1_duration = _opt_float(milestones["m1"].get("durationSeconds"))
    total_milestone_duration: float | None = None
    if isinstance(milestones, dict) and milestones:
        vals = [
            _opt_float(m_entry.get("durationSeconds"))
            for m_entry in milestones.values()
            if isinstance(m_entry, dict)
        ]
        present = [v for v in vals if v is not None]
        if present:
            total_milestone_duration = round(sum(present), 2)

    local_inf = (run_meta or {}).get("localInference") if isinstance(run_meta, dict) else {}
    phase_timings = local_inf.get("phaseTimings") if isinstance(local_inf, dict) else None
    basalt_totals = local_inf.get("basaltTotals") if isinstance(local_inf, dict) else None

    bench_seconds = _opt_float((phase_timings or {}).get("benchSeconds")) if isinstance(phase_timings, dict) else None
    inference_seconds = _opt_float((basalt_totals or {}).get("inferenceSeconds")) if isinstance(basalt_totals, dict) else None

    ref_duration = m1_duration if m1_duration is not None else total_milestone_duration
    non_inference_seconds: float | None = None
    inference_share: float | None = None
    if ref_duration is not None and inference_seconds is not None and ref_duration > 0:
        non_inference_seconds = round(max(0.0, ref_duration - inference_seconds), 3)
        inference_share = round(min(1.0, inference_seconds / ref_duration), 4)

    def _cost(seconds: float | None, rate_per_hr: float | None) -> float | None:
        if seconds is None or rate_per_hr is None:
            return None
        return round((seconds / 3600.0) * rate_per_hr, 5)

    m1_compute_cost = _cost(m1_duration, dph_base)
    m1_compute_and_disk_cost = _cost(m1_duration, effective_dph)
    bench_compute_cost = _cost(bench_seconds or total_milestone_duration, dph_base)
    wall_compute_and_disk_cost = _cost(total_wall_seconds, effective_dph)
    est_ingress_cost = round(est_ingress_gb * inet_down_cost, 5) if inet_down_cost is not None else None
    est_all_in_cost = (
        round(wall_compute_and_disk_cost + (est_ingress_cost or 0.0), 5)
        if wall_compute_and_disk_cost is not None
        else None
    )

    cpu_name = src.get("cpu_name")
    mobo_name = src.get("mobo_name")

    record: dict[str, Any] = {
        "instanceId": int(instance_id),
        "offerId": _opt_int(src.get("id")),
        "machineId": _opt_int(src.get("machine_id")),
        "hostId": _opt_int(src.get("host_id")),
        "label": label,
        "requestedGpu": requested_gpu,
        "offerHardware": {
            "gpuName": src.get("gpu_name"),
            "numGpus": _opt_int(src.get("num_gpus")) or 1,
            "gpuRamMiB": _opt_float(src.get("gpu_ram")),
            "gpuMemBwGBs": _opt_float(src.get("gpu_mem_bw")),
            "cpuName": cpu_name,
            "cpuCores": _opt_int(src.get("cpu_cores")),
            "cpuCoresEffective": _opt_float(src.get("cpu_cores_effective")),
            "cpuGhz": _opt_float(src.get("cpu_ghz")),
            "cpuRamMiB": _opt_float(src.get("cpu_ram")),
            "hasAvx": _opt_int(src.get("has_avx")),
            "moboName": mobo_name,
            "inferredRamPlatform": guess_ram_platform(cpu_name, mobo_name),
            "pciGen": _opt_float(src.get("pci_gen")),
            "gpuLanes": _opt_int(src.get("gpu_lanes")),
            "pcieBwGBs": _opt_float(src.get("pcie_bw")),
            "diskName": src.get("disk_name"),
            "diskBwMBs": _opt_float(src.get("disk_bw")),
            "inetDownMbps": _opt_float(src.get("inet_down")),
            "inetUpMbps": _opt_float(src.get("inet_up")),
            "cudaMaxGood": _opt_float(src.get("cuda_max_good")),
            "driverVersion": src.get("driver_version"),
            "reliability": _opt_float(src.get("reliability")),
            "verification": src.get("verification"),
            "geolocation": src.get("geolocation"),
        },
        "pricing": {
            "dphBase": round(dph_base, 6) if dph_base is not None else None,
            "dphTotalOffer": round(dph_total_offer, 6) if dph_total_offer is not None else None,
            "storageCostPerGbMo": round(storage_cost, 6) if storage_cost is not None else None,
            "diskGb": float(disk_gb),
            "effectiveDphWithDisk": round(effective_dph, 6) if effective_dph is not None else None,
            "inetDownCostPerGb": round(inet_down_cost, 6) if inet_down_cost is not None else None,
            "inetUpCostPerGb": round(inet_up_cost, 6) if inet_up_cost is not None else None,
        },
        "timings": {
            "createdAt": created_at,
            "sshReadyAt": ssh_ready_at,
            "destroyedAt": destroyed_at,
            "totalWallSeconds": round(total_wall_seconds, 2),
            "bootAndSshSeconds": round(boot_and_ssh_seconds, 2) if boot_and_ssh_seconds is not None else None,
            "m1DurationSeconds": m1_duration,
            "totalMilestoneDurationSeconds": total_milestone_duration,
            "benchDurationSeconds": bench_seconds,
            "inferenceSeconds": inference_seconds,
            "nonInferenceSeconds": non_inference_seconds,
            "inferenceShare": inference_share,
        },
        "costs": {
            "m1ComputeCostUsd": m1_compute_cost,
            "m1ComputeAndDiskCostUsd": m1_compute_and_disk_cost,
            "benchComputeCostUsd": bench_compute_cost,
            "allInWallComputeAndDiskCostUsd": wall_compute_and_disk_cost,
            "estIngressGb": est_ingress_gb,
            "estIngressCostUsd": est_ingress_cost,
            "estAllInTotalCostUsd": est_all_in_cost,
        },
    }
    if actual_charges is not None:
        record["actualCharges"] = actual_charges
    return record


def enrich_synced_run_with_vast_meta(
    run_dir: Path,
    *,
    instance_id: int,
    offer: dict[str, Any],
    instance_info: dict[str, Any] | None,
    requested_gpu: str,
    label: str,
    disk_gb: float,
    created_at: str,
    ssh_ready_at: str | None,
    destroyed_at: str | None,
    total_wall_seconds: float,
    boot_and_ssh_seconds: float | None,
    actual_charges: dict[str, Any] | None = None,
) -> dict[str, Any] | None:
    """Merge Vast.ai hardware, pricing, timing, and cost metrics into a synced run's meta.json."""
    meta_path = run_dir / "meta.json"
    if not meta_path.is_file():
        return None
    try:
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        if not isinstance(meta, dict):
            return None
    except Exception:
        return None
    vast_record = build_vast_meta_record(
        instance_id=instance_id,
        offer=offer,
        instance_info=instance_info,
        requested_gpu=requested_gpu,
        label=label,
        disk_gb=disk_gb,
        created_at=created_at,
        ssh_ready_at=ssh_ready_at,
        destroyed_at=destroyed_at,
        total_wall_seconds=total_wall_seconds,
        boot_and_ssh_seconds=boot_and_ssh_seconds,
        run_meta=meta,
        actual_charges=actual_charges,
    )
    meta["vast"] = vast_record
    _write_json_atomic(meta_path, meta)
    return vast_record


def run_single_model_on_vast(
    *,
    args: argparse.Namespace,
    client: VastClient,
    allocator: OfferAllocator,
    spec: dict[str, Any],
    single_manifest_text: str,
    label: str,
    image: str,
    suite_path: Path,
    output_dir: Path,
    ssh_key: str | None,
    hf_token: str | None,
    prefer_distinct_hosts: bool = False,
) -> dict[str, Any]:
    name = spec["name"]
    log_prefix = f"[vast:{name}]"
    min_ram_gb, disk_gb = effective_host_requirements(args, spec)
    requested_gpu = str(spec.get("gpu") or args.gpu or REQUIRED_GPU)
    _, gpu_spec = resolve_gpu_spec(requested_gpu)
    result: dict[str, Any] = {
        "name": name,
        "gpu": gpu_spec["canonical"],
        "state": "failed",
        "instanceId": None,
        "offerId": None,
        "machineId": None,
        "dphBase": None,
        "dphTotal": None,
        "elapsedHours": 0.0,
        "estCost": None,
        "m1ComputeCostUsd": None,
        "syncedRuns": [],
        "error": None,
    }
    if _SHUTDOWN_EVENT.is_set() or _SHUTDOWN_SIGNAL is not None:
        result["state"] = "interrupted"
        result["error"] = f"interrupted by {_SHUTDOWN_SIGNAL or 'signal'} before provisioning"
        return result

    search_kwargs = _search_kwargs_for_requirements(args, min_ram_gb=min_ram_gb, disk_gb=disk_gb, spec=spec)
    cost_campaign = spec.get("costCampaign")
    cost_tiers: list[dict[str, Any]] | None = None
    if cost_campaign and not getattr(args, "no_auto_gpu", False) and args.offer_id is None:
        try:
            loaded = load_cost_campaign_tiers(str(cost_campaign))
            if loaded:
                cost_tiers = loaded
                _log(f"{log_prefix} Auto-GPU cost picker enabled via campaign '{cost_campaign}' ({len(loaded)} tier(s)).")
        except Exception as exc:
            _log(f"{log_prefix} Warning: failed to load cost campaign '{cost_campaign}': {exc}; falling back to {gpu_spec['canonical']}.", err=True)

    attempts = max(1, int(args.max_provision_attempts))
    instance_id: int | None = None
    claimed_offer: dict[str, Any] | None = None
    instance_info: dict[str, Any] | None = None
    dph_total: float | None = None
    dph_base: float | None = None
    selected_gpu_canonical = gpu_spec["canonical"]
    selected_num_gpus = int(spec["numGpus"]) if spec.get("numGpus") is not None else int(args.num_gpus)
    effective_manifest_text = single_manifest_text
    start_epoch = time.time()
    created_at = utc_now()
    ssh_ready_at: str | None = None
    boot_and_ssh_seconds: float | None = None
    ssh_host = ""
    ssh_port = 0

    for attempt in range(attempts):
        if _SHUTDOWN_EVENT.is_set() or _SHUTDOWN_SIGNAL is not None:
            result["state"] = "interrupted"
            result["error"] = f"interrupted by {_SHUTDOWN_SIGNAL or 'signal'}"
            return result

        selected_tier_info: dict[str, Any] | None = None
        offer: dict[str, Any] | None = None
        if cost_tiers:
            picked = allocator.acquire_best_by_cost(
                client,
                search_kwargs,
                cost_tiers,
                disk_gb=disk_gb,
                cli_min_gpu_ram_gb=getattr(args, "min_gpu_ram", None),
                prefer_distinct_machines=True,
                prefer_distinct_hosts=prefer_distinct_hosts,
            )
            if picked is not None:
                offer, selected_tier_info = picked
                selected_gpu_canonical = selected_tier_info["gpuCanonical"]
                selected_num_gpus = int(selected_tier_info["numGpus"])
                effective_manifest_text = inject_split_server_args(single_manifest_text, selected_num_gpus)
                result["gpu"] = selected_gpu_canonical
                _log(
                    f"{log_prefix} Cost picker selected {selected_tier_info['label']} "
                    f"(est. ${selected_tier_info['estM1CostUsd']:.3f} / {selected_tier_info['normHours'] * 60.0:.1f}m @ "
                    f"${selected_tier_info['estDphWithDisk']:.3f}/hr incl. disk)"
                )
        if offer is None:
            selected_gpu_canonical = gpu_spec["canonical"]
            selected_num_gpus = int(spec["numGpus"]) if spec.get("numGpus") is not None else int(args.num_gpus)
            effective_manifest_text = single_manifest_text
            result["gpu"] = selected_gpu_canonical
            offer = allocator.acquire(
                client,
                search_kwargs,
                explicit_offer_id=args.offer_id,
                prefer_distinct_machines=True,
                prefer_distinct_hosts=prefer_distinct_hosts,
            )
        if offer is None:
            msg = (
                f"No matching unclaimed {gpu_spec['label']} offer found "
                f"(min_ram={min_ram_gb}G, disk={disk_gb}G)"
            )
            _log(f"{log_prefix} {msg}", err=True)
            result["error"] = msg
            return result

        offer_id = int(offer["id"])
        dph_total = float(offer["dph_total"]) if offer.get("dph_total") is not None else None
        dph_base = float(offer["dph_base"]) if offer.get("dph_base") is not None else dph_total
        _log(
            f"{log_prefix} Provisioning attempt {attempt + 1}/{attempts}: "
            f"offer={offer_id} machine={offer.get('machine_id')} gpu={offer.get('gpu_name')} "
            f"dph_base={dph_base} dph_total={dph_total} min_ram={min_ram_gb}G disk={disk_gb}G"
        )
        try:
            created = client.create_instance(
                offer_id=offer_id,
                image=image,
                disk_gb=disk_gb,
                label=label,
                onstart=MINIMAL_ONSTART,
            )
        except Exception as exc:
            _log(f"{log_prefix} Create failed on offer {offer_id}: {exc}", err=True)
            allocator.release(offer, failed=True)
            result["error"] = str(exc)
            if attempt == attempts - 1 or _SHUTDOWN_EVENT.is_set():
                return result
            continue

        instance_id = int(created["new_contract"])
        claimed_offer = offer
        start_epoch = time.time()
        created_at = utc_now()
        save_active_state(instance_id, {
            "instanceId": instance_id,
            "offerId": offer_id,
            "machineId": offer.get("machine_id"),
            "gpu": selected_gpu_canonical,
            "model": name,
            "minRamGb": min_ram_gb,
            "diskGb": disk_gb,
            "image": image,
            "label": label,
            "dphBase": dph_base,
            "dphTotal": dph_total,
            "createdAt": created_at,
            "outputDir": str(output_dir),
            "suite": str(suite_path),
        })
        _log(f"{log_prefix} Created instance {instance_id}")
        try:
            ssh_host, ssh_port, instance_info = wait_for_instance_ssh(
                client,
                instance_id,
                args.boot_timeout,
                log_prefix=log_prefix,
            )
            break
        except Exception as exc:
            _log(f"{log_prefix} Boot failed on instance {instance_id}: {exc}", err=True)
            keep_this = args.keep_instance or (args.keep_on_error and attempt == attempts - 1)
            teardown_instance(
                client,
                instance_id,
                keep=keep_this,
                start_epoch=start_epoch,
                dph_total=dph_total,
                synced_runs=[],
                output_dir=output_dir,
                log_prefix=log_prefix,
            )
            allocator.release(claimed_offer, failed=True)
            claimed_offer = None
            result["instanceId"] = instance_id
            result["offerId"] = offer_id
            result["dphBase"] = dph_base
            result["dphTotal"] = dph_total
            result["elapsedHours"] = max(0.0, (time.time() - start_epoch) / 3600.0)
            result["estCost"] = result["elapsedHours"] * dph_total if dph_total is not None else None
            result["error"] = str(exc)
            instance_id = None
            if attempt == attempts - 1 or _SHUTDOWN_EVENT.is_set() or _SHUTDOWN_SIGNAL is not None:
                if _SHUTDOWN_EVENT.is_set() or _SHUTDOWN_SIGNAL is not None:
                    result["state"] = "interrupted"
                return result

    assert instance_id is not None and claimed_offer is not None
    final_state = "failed"
    synced_runs: list[str] = []
    err_msg: str | None = None
    try:
        remote = RemoteRunner(ssh_host, ssh_port, ssh_key=ssh_key)
        _log(f"{log_prefix} Waiting for SSH at root@{ssh_host}:{ssh_port}...")
        remote.wait_ready(timeout_seconds=min(args.boot_timeout, 180))
        ssh_ready_at = utc_now()
        boot_and_ssh_seconds = max(0.0, time.time() - start_epoch)
        env_text = build_remote_env_content(image, hf_token=hf_token)
        remote.upload_suite_and_env(effective_manifest_text, env_text)
        remote.start_detached_suite(resume=args.resume, stop_on_error=args.stop_on_error)
        _log(f"{log_prefix} Started detached run on instance {instance_id}.")
        final_state, synced_runs, last_status = poll_and_sync_suite(
            remote,
            output_dir,
            instance_id,
            poll_interval=args.poll_interval,
            ssh_grace_seconds=args.ssh_grace_seconds,
            max_hours=args.max_hours,
            log_prefix=log_prefix,
        )
        if final_state != "completed" and isinstance(last_status, dict):
            runs = last_status.get("runs") or []
            if runs and isinstance(runs[0], dict) and runs[0].get("error"):
                err_msg = str(runs[0]["error"])
            elif last_status.get("error"):
                err_msg = str(last_status["error"])
    except InterruptedError as exc:
        _log(f"{log_prefix} Interrupted on instance {instance_id}: {exc}", err=True)
        final_state = "interrupted"
        err_msg = str(exc)
    except Exception as exc:
        _log(f"{log_prefix} Error during remote run on instance {instance_id}: {exc}", err=True)
        final_state = "failed"
        err_msg = str(exc)
    finally:
        keep_final = args.keep_instance or (args.keep_on_error and final_state != "completed")
        teardown_instance(
            client,
            instance_id,
            keep=keep_final,
            start_epoch=start_epoch,
            dph_total=dph_total,
            synced_runs=synced_runs,
            output_dir=output_dir,
            log_prefix=log_prefix,
        )
        allocator.release(claimed_offer, failed=False)

    destroyed_at = utc_now()
    total_wall_seconds = max(0.0, time.time() - start_epoch)
    elapsed_hours = total_wall_seconds / 3600.0
    actual_charges: dict[str, Any] | None = None
    if synced_runs:
        try:
            charge_rows = client.fetch_instance_charges(start_epoch - 86400.0, time.time() + 86400.0)
            actual_charges = parse_instance_charge_summary(charge_rows, instance_id)
            if actual_charges is not None:
                _log(
                    f"{log_prefix} Actual Vast.ai charges for {instance_id}: "
                    f"${actual_charges['totalUsd']:.3f} "
                    f"(gpu=${actual_charges['gpuUsd']:.3f}, disk=${actual_charges['diskUsd']:.3f}, "
                    f"bwd=${actual_charges['downloadUsd']:.3f}, bwu=${actual_charges['uploadUsd']:.3f})"
                )
        except Exception as exc:
            _log(f"{log_prefix} Warning: failed to fetch actual Vast.ai charges for {instance_id}: {exc}", err=True)

    m1_compute_cost: float | None = None
    for run_dir_name in synced_runs:
        vast_meta = enrich_synced_run_with_vast_meta(
            output_dir / run_dir_name,
            instance_id=instance_id,
            offer=claimed_offer,
            instance_info=instance_info,
            requested_gpu=selected_gpu_canonical,
            label=label,
            disk_gb=disk_gb,
            created_at=created_at,
            ssh_ready_at=ssh_ready_at,
            destroyed_at=destroyed_at,
            total_wall_seconds=total_wall_seconds,
            boot_and_ssh_seconds=boot_and_ssh_seconds,
            actual_charges=actual_charges,
        )
        if vast_meta and vast_meta.get("costs", {}).get("m1ComputeCostUsd") is not None:
            m1_compute_cost = vast_meta["costs"]["m1ComputeCostUsd"]

    result.update({
        "state": final_state,
        "instanceId": instance_id,
        "offerId": int(claimed_offer["id"]),
        "machineId": claimed_offer.get("machine_id"),
        "dphBase": dph_base,
        "dphTotal": dph_total,
        "elapsedHours": elapsed_hours,
        "estCost": elapsed_hours * dph_total if dph_total is not None else None,
        "actualCostUsd": actual_charges["totalUsd"] if actual_charges is not None else None,
        "m1ComputeCostUsd": m1_compute_cost,
        "syncedRuns": synced_runs,
        "error": err_msg,
    })
    _log(f"{log_prefix} Final state: {final_state}")
    return result


def _print_run_summary(results: list[dict[str, Any]]) -> None:
    if not results:
        return
    header = f"{'Model':<28}  {'State':<16}  {'Instance':>10}  {'Hours':>6}  {'Est.$':>7}  {'Actual$':>8}  {'Synced'}"
    _log("")
    _log(header)
    _log("-" * len(header))
    total_cost = 0.0
    any_cost = False
    total_actual = 0.0
    any_actual = False
    for r in results:
        inst_str = str(r["instanceId"]) if r.get("instanceId") is not None else "-"
        hours_str = f"{float(r.get('elapsedHours') or 0.0):.2f}"
        est = r.get("estCost")
        if est is not None:
            any_cost = True
            total_cost += float(est)
            cost_str = f"${float(est):.3f}"
        else:
            cost_str = "-"
        actual = r.get("actualCostUsd")
        if actual is not None:
            any_actual = True
            total_actual += float(actual)
            actual_str = f"${float(actual):.3f}"
        else:
            actual_str = "-"
        synced = ", ".join(r.get("syncedRuns") or []) or "-"
        _log(
            f"{str(r.get('name') or '')[:28]:<28}  {str(r.get('state') or ''):<16}  "
            f"{inst_str:>10}  {hours_str:>6}  {cost_str:>7}  {actual_str:>8}  {synced}"
        )
    if any_cost:
        _log(f"Total est. spend: ${total_cost:.3f}")
    if any_actual:
        _log(f"Total actual billed: ${total_actual:.3f}")


def cmd_run(args: argparse.Namespace) -> int:
    suite_mod = _load_suite_module()
    suite_path = Path(args.suite).resolve()
    try:
        raw_manifest = json.loads(suite_path.read_text(encoding="utf-8"))
        _, all_specs = suite_mod.load_and_validate_suite(suite_path)
        specs = suite_mod.filter_runs(all_specs, args.run)
    except Exception as exc:
        print(f"Suite validation failed before renting GPU: {exc}", file=sys.stderr)
        return 2

    if args.parallel and args.concurrency is not None:
        print("Error: --parallel and --concurrency are mutually exclusive.", file=sys.stderr)
        return 2
    if args.concurrency is not None and args.concurrency < 1:
        print(f"Error: --concurrency must be >= 1 (got {args.concurrency}).", file=sys.stderr)
        return 2
    if args.offer_id is not None and len(specs) > 1:
        print(
            "Error: --offer-id can only be used when 1 model is selected "
            "(pass --run <name> or provide a single-model manifest).",
            file=sys.stderr,
        )
        return 2

    concurrency = len(specs) if args.parallel else (args.concurrency or 1)
    concurrency = max(1, min(concurrency, len(specs)))

    output_dir = Path(args.output_dir).resolve()
    output_dir.mkdir(parents=True, exist_ok=True)
    image = args.image or default_image()
    ts = int(time.time())
    labels: dict[str, str] = {}
    manifest_texts: dict[str, str] = {}
    for spec in specs:
        name = spec["name"]
        if args.label:
            labels[name] = args.label if len(specs) == 1 else f"{args.label}-{name}"
        else:
            labels[name] = f"x-space-{name}-{ts}"
        manifest_texts[name] = json.dumps(
            suite_mod.build_single_run_manifest(raw_manifest, name),
            indent=2,
        ) + "\n"

    ssh_key = args.ssh_key or default_ssh_key()
    hf_token, hf_token_source = load_hf_token(args.hf_token_file)
    if any(s.get("hfRepo") for s in specs) and not hf_token:
        _log(
            "[vast] Warning: no HF token found (checked --hf-token-file, HF_TOKEN, ~/HF_VAST); "
            "downloads will be unauthenticated.",
            err=True,
        )

    api_key = load_api_key(args.api_key_file)
    client = VastClient(api_key, args.api_base)
    distinct_machines = bool(getattr(args, "distinct_machines", False))
    allocator = OfferAllocator(avoid_reused_machines=distinct_machines)

    if args.dry_run:
        # Allocate strictest host requirements first so RAM/disk-constrained models get matching offers.
        ordered_specs = sorted(
            specs,
            key=lambda s: (
                effective_host_requirements(args, s)[0] or 0.0,
                effective_host_requirements(args, s)[1],
            ),
            reverse=True,
        )
        planned_by_name: dict[str, dict[str, Any]] = {}
        claimed_for_dry_run: list[dict[str, Any]] = []
        for spec in ordered_specs:
            min_ram_gb, disk_gb = effective_host_requirements(args, spec)
            req_gpu = str(spec.get("gpu") or args.gpu or REQUIRED_GPU)
            _, gpu_spec = resolve_gpu_spec(req_gpu)
            search_kwargs = _search_kwargs_for_requirements(args, min_ram_gb=min_ram_gb, disk_gb=disk_gb, spec=spec)
            offer: dict[str, Any] | None = None
            tier_info: dict[str, Any] | None = None
            cost_campaign = spec.get("costCampaign")
            if cost_campaign and not getattr(args, "no_auto_gpu", False) and args.offer_id is None:
                try:
                    tiers = load_cost_campaign_tiers(str(cost_campaign))
                except Exception as exc:
                    print(f"Warning: failed to load cost campaign '{cost_campaign}': {exc}", file=sys.stderr)
                    tiers = []
                if tiers:
                    picked = allocator.acquire_best_by_cost(
                        client,
                        search_kwargs,
                        tiers,
                        disk_gb=disk_gb,
                        cli_min_gpu_ram_gb=getattr(args, "min_gpu_ram", None),
                        prefer_distinct_machines=(concurrency > 1 or distinct_machines),
                        prefer_distinct_hosts=distinct_machines,
                    )
                    if picked is not None:
                        offer, tier_info = picked
            if offer is None:
                offer = allocator.acquire(
                    client,
                    search_kwargs,
                    explicit_offer_id=args.offer_id,
                    prefer_distinct_machines=(concurrency > 1 or distinct_machines),
                    prefer_distinct_hosts=distinct_machines,
                )
            if offer is None:
                print(
                    f"No matching Vast.ai {gpu_spec['label']} offer found for {spec['name']} "
                    f"(min_ram={min_ram_gb}G, disk={disk_gb}G).",
                    file=sys.stderr,
                )
                return 1
            claimed_for_dry_run.append(offer)
            plan_entry: dict[str, Any] = {
                "name": spec["name"],
                "gpu": tier_info["gpuCanonical"] if tier_info else gpu_spec["canonical"],
                "label": labels[spec["name"]],
                "minRamGb": min_ram_gb,
                "diskGb": disk_gb,
                "selectedOffer": {
                    "id": offer.get("id"),
                    "machine_id": offer.get("machine_id"),
                    "host_id": offer.get("host_id"),
                    "gpu_name": offer.get("gpu_name"),
                    "num_gpus": offer.get("num_gpus"),
                    "gpu_ram": offer.get("gpu_ram"),
                    "cpu_name": offer.get("cpu_name"),
                    "cpu_cores_effective": offer.get("cpu_cores_effective"),
                    "cpu_ram": offer.get("cpu_ram"),
                    "mobo_name": offer.get("mobo_name"),
                    "inferred_ram_platform": guess_ram_platform(offer.get("cpu_name"), offer.get("mobo_name")),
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
            if cost_campaign:
                plan_entry["costCampaign"] = cost_campaign
            if tier_info is not None:
                plan_entry["costSelection"] = tier_info
            planned_by_name[spec["name"]] = plan_entry
            if concurrency == 1 and not distinct_machines:
                allocator.release(offer, failed=False)
        for offer in claimed_for_dry_run:
            allocator.release(offer, failed=False)

        instances = [planned_by_name[s["name"]] for s in specs]
        first = instances[0]
        print(json.dumps({
            "dryRun": True,
            "singleModelPerContainer": True,
            "concurrency": concurrency,
            "image": image,
            "label": first["label"],
            "diskGb": first["diskGb"],
            "sshKey": ssh_key,
            "hfTokenSource": hf_token_source,
            "suiteRuns": [s["name"] for s in specs],
            "selectedOffer": first["selectedOffer"],
            "instances": instances,
            "onstart": MINIMAL_ONSTART,
            "remoteEnvKeys": sorted(["BENCH_IMAGE", *(["HF_TOKEN"] if hf_token else [])]),
        }, indent=2))
        return 0

    _install_signal_handlers()
    results_by_name: dict[str, dict[str, Any]] = {}

    if concurrency == 1:
        for spec in specs:
            name = spec["name"]
            res = run_single_model_on_vast(
                args=args,
                client=client,
                allocator=allocator,
                spec=spec,
                single_manifest_text=manifest_texts[name],
                label=labels[name],
                image=image,
                suite_path=suite_path,
                output_dir=output_dir,
                ssh_key=ssh_key,
                hf_token=hf_token,
                prefer_distinct_hosts=distinct_machines,
            )
            results_by_name[name] = res
            if _SHUTDOWN_EVENT.is_set() or _SHUTDOWN_SIGNAL is not None:
                break
    else:
        ordered_specs = sorted(
            specs,
            key=lambda s: (
                effective_host_requirements(args, s)[0] or 0.0,
                effective_host_requirements(args, s)[1],
            ),
            reverse=True,
        )
        _log(f"[vast] Launching {len(ordered_specs)} model(s) across separate machines (concurrency={concurrency}).")
        with concurrent.futures.ThreadPoolExecutor(max_workers=concurrency) as executor:
            pending: dict[concurrent.futures.Future[dict[str, Any]], str] = {}
            for spec in ordered_specs:
                name = spec["name"]
                fut = executor.submit(
                    run_single_model_on_vast,
                    args=args,
                    client=client,
                    allocator=allocator,
                    spec=spec,
                    single_manifest_text=manifest_texts[name],
                    label=labels[name],
                    image=image,
                    suite_path=suite_path,
                    output_dir=output_dir,
                    ssh_key=ssh_key,
                    hf_token=hf_token,
                    prefer_distinct_hosts=distinct_machines,
                )
                pending[fut] = name

            while pending:
                done, _ = concurrent.futures.wait(pending.keys(), timeout=1.0)
                for fut in done:
                    name = pending.pop(fut)
                    try:
                        results_by_name[name] = fut.result()
                    except Exception as exc:
                        _log(f"[vast:{name}] Unhandled worker error: {exc}", err=True)
                        results_by_name[name] = {
                            "name": name,
                            "state": "failed",
                            "instanceId": None,
                            "offerId": None,
                            "dphTotal": None,
                            "elapsedHours": 0.0,
                            "estCost": None,
                            "syncedRuns": [],
                            "error": str(exc),
                        }

    ordered_results = [
        results_by_name.get(
            s["name"],
            {
                "name": s["name"],
                "state": "interrupted" if (_SHUTDOWN_EVENT.is_set() or _SHUTDOWN_SIGNAL is not None) else "skipped",
                "instanceId": None,
                "offerId": None,
                "dphTotal": None,
                "elapsedHours": 0.0,
                "estCost": None,
                "syncedRuns": [],
                "error": None,
            },
        )
        for s in specs
    ]
    _print_run_summary(ordered_results)

    if _SHUTDOWN_EVENT.is_set() or _SHUTDOWN_SIGNAL is not None:
        return 130
    if all(r.get("state") == "completed" for r in ordered_results):
        return 0
    return 1


def cmd_attach(args: argparse.Namespace) -> int:
    _install_signal_handlers()
    api_key = load_api_key(args.api_key_file)
    client = VastClient(api_key, args.api_base)
    instance_id = args.instance
    output_dir = Path(args.output_dir).resolve()
    output_dir.mkdir(parents=True, exist_ok=True)
    inst = client.get_instance(instance_id)
    if inst is None:
        print(f"Instance {instance_id} not found.", file=sys.stderr)
        return 1
    ssh_host = inst.get("ssh_host")
    ssh_port = inst.get("ssh_port")
    if not ssh_host or not ssh_port:
        ssh_host, ssh_port, inst = wait_for_instance_ssh(client, instance_id, args.boot_timeout)
    dph_total = float(inst["dph_total"]) if inst.get("dph_total") is not None else None
    start_epoch = time.time()
    final_state = "failed"
    synced_runs: list[str] = []
    try:
        remote = RemoteRunner(str(ssh_host), int(ssh_port), ssh_key=args.ssh_key or default_ssh_key())
        remote.wait_ready(timeout_seconds=120)
        final_state, synced_runs, _ = poll_and_sync_suite(
            remote,
            output_dir,
            instance_id,
            poll_interval=args.poll_interval,
            ssh_grace_seconds=args.ssh_grace_seconds,
            max_hours=args.max_hours,
        )
    except Exception as exc:
        print(f"[vast] Error while attached to instance {instance_id}: {exc}", file=sys.stderr, flush=True)
        final_state = "failed"
    finally:
        keep_final = args.keep_instance or (args.keep_on_error and final_state != "completed")
        teardown_instance(
            client,
            instance_id,
            keep=keep_final,
            start_epoch=start_epoch,
            dph_total=dph_total,
            synced_runs=synced_runs,
            output_dir=output_dir,
        )
    return 0 if final_state == "completed" else 1


def cmd_reconcile_costs(args: argparse.Namespace) -> int:
    runs_dir = Path(args.runs_dir).resolve()
    if not runs_dir.is_dir():
        print(f"Runs directory does not exist: {runs_dir}", file=sys.stderr)
        return 1

    wanted = set()
    for raw in args.run or []:
        for part in str(raw).split(","):
            name = part.strip()
            if name:
                wanted.add(name)

    targets: list[tuple[Path, dict[str, Any], int]] = []
    min_epoch: float | None = None
    max_epoch: float | None = None
    now_epoch = time.time()
    for meta_path in sorted(runs_dir.glob("*/meta.json")):
        if wanted and meta_path.parent.name not in wanted:
            continue
        try:
            meta = json.loads(meta_path.read_text(encoding="utf-8"))
        except Exception:
            continue
        if not isinstance(meta, dict):
            continue
        vast = meta.get("vast")
        if not isinstance(vast, dict):
            continue
        iid = _opt_int(vast.get("instanceId"))
        if iid is None:
            continue
        timings = vast.get("timings") if isinstance(vast.get("timings"), dict) else {}
        t_start = _parse_iso_epoch(timings.get("createdAt"))
        t_end = _parse_iso_epoch(timings.get("destroyedAt"))
        if t_start is None:
            t_start = now_epoch - float(args.days) * 86400.0
        if t_end is None:
            t_end = now_epoch
        min_epoch = t_start if min_epoch is None else min(min_epoch, t_start)
        max_epoch = t_end if max_epoch is None else max(max_epoch, t_end)
        targets.append((meta_path, meta, iid))

    if not targets:
        print(f"No runs with vast.instanceId found under {runs_dir}.")
        return 0

    api_key = load_api_key(args.api_key_file)
    client = VastClient(api_key, args.api_base)
    assert min_epoch is not None and max_epoch is not None
    charge_rows = client.fetch_instance_charges(min_epoch - 86400.0, max_epoch + 86400.0)
    fetched_at = utc_now()

    print(
        f"{'Run':<36}  {'Instance':>9}  {'Est.All$':>8}  {'GPU$':>7}  {'Disk$':>6}  "
        f"{'BWD$ (GB)':>13}  {'BWU$ (GB)':>12}  {'Actual$':>8}"
    )
    print("-" * 116)
    updated = 0
    total_actual = 0.0
    total_est = 0.0
    any_est = False
    for meta_path, meta, iid in targets:
        summary = parse_instance_charge_summary(charge_rows, iid, fetched_at=fetched_at)
        vast = meta["vast"]
        est_all = _opt_float((vast.get("costs") or {}).get("estAllInTotalCostUsd"))
        est_str = f"${est_all:.3f}" if est_all is not None else "-"
        if est_all is not None:
            any_est = True
            total_est += est_all
        if summary is None:
            print(f"{meta_path.parent.name[:36]:<36}  {iid:>9}  {est_str:>8}  {'(no charges found)'}")
            continue
        total_actual += summary["totalUsd"]
        bwd_gb = f"{summary['downloadGb']:.1f}G" if summary["downloadGb"] is not None else "?"
        bwu_gb = f"{summary['uploadGb']:.1f}G" if summary["uploadGb"] is not None else "?"
        gpu_str = f"${summary['gpuUsd']:.3f}"
        disk_str = f"${summary['diskUsd']:.3f}"
        bwd_str = f"${summary['downloadUsd']:.3f} ({bwd_gb})"
        bwu_str = f"${summary['uploadUsd']:.3f} ({bwu_gb})"
        tot_str = f"${summary['totalUsd']:.3f}"
        print(
            f"{meta_path.parent.name[:36]:<36}  {iid:>9}  {est_str:>8}  "
            f"{gpu_str:>7}  {disk_str:>6}  "
            f"{bwd_str:>13}  {bwu_str:>12}  {tot_str:>8}"
        )
        if not args.dry_run:
            vast["actualCharges"] = summary
            _write_json_atomic(meta_path, meta)
            updated += 1

    est_total_str = f" (est. all-in: ${total_est:.3f})" if any_est else ""
    mode_str = " [dry-run]" if args.dry_run else f" (updated {updated}/{len(targets)} meta.json)"
    print(f"Total actual billed: ${total_actual:.3f}{est_total_str}{mode_str}")
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Rent a Vast.ai GPU, run an x-space suite, retrieve artifacts, and destroy it.")
    parser.add_argument("--api-base", default=DEFAULT_API_BASE, help=f"Vast.ai API base URL (default: {DEFAULT_API_BASE}).")
    parser.add_argument("--api-key-file", default=None, help="File containing Vast.ai API key (fallback: VAST_API_KEY env).")
    sub = parser.add_subparsers(dest="command", required=True)

    p_search = sub.add_parser("search", help="Search available Vast.ai GPU offers.")
    add_search_args(p_search)
    p_search.add_argument("--top", type=int, default=20, help="Number of cheapest offers to display (default: 20).")
    p_search.set_defaults(func=cmd_search)

    p_status = sub.add_parser("status", help="List active Vast.ai instances.")
    p_status.set_defaults(func=cmd_status)

    p_destroy = sub.add_parser("destroy", help="Destroy a Vast.ai instance and verify billing stopped.")
    p_destroy.add_argument("--instance", type=int, required=True, help="Vast.ai instance ID.")
    p_destroy.set_defaults(func=cmd_destroy)

    p_run = sub.add_parser("run", help="Rent one GPU per model, run benchmarks (sequentially or concurrently), sync artifacts, and destroy.")
    add_search_args(p_run)
    p_run.add_argument("--suite", required=True, help="Path to suite JSON manifest.")
    p_run.add_argument("--run", action="append", default=None, help="Select specific run name(s) from the manifest (repeatable or comma-separated).")
    p_run.add_argument("--concurrency", type=int, default=None, help="Max concurrent Vast.ai instances (default: 1; mutually exclusive with --parallel).")
    p_run.add_argument("--parallel", action="store_true", help="Run all selected models concurrently on separate machines.")
    p_run.add_argument("--distinct-machines", action="store_true", help="Never reuse the same Vast machine_id across runs (and prefer distinct host_ids).")
    p_run.add_argument("--offer-id", type=int, default=None, help="Explicit Vast.ai offer ID (only allowed when 1 model is selected).")
    p_run.add_argument("--image", default=None, help="Container image (default: ghcr.io/xpid-dev/x-space-vast:<BENCH_VERSION>).")
    p_run.add_argument("--label", default=None, help="Instance label (or prefix when running multiple models) on Vast.ai.")
    p_run.add_argument("--output-dir", default=str(_REPO_ROOT / "runs"), help="Local directory for synced runs (default: ./runs).")
    p_run.add_argument("--ssh-key", default=None, help="Path to SSH private key for Vast.ai (default: ~/.ssh/id_ed25519).")
    p_run.add_argument("--hf-token-file", default=None, help="File containing Hugging Face token (fallback: HF_TOKEN env, ~/HF_VAST).")
    p_run.add_argument("--boot-timeout", type=int, default=1200, help="Seconds to wait for instance boot & SSH (default: 1200).")
    p_run.add_argument("--poll-interval", type=int, default=30, help="Status polling interval in seconds (default: 30).")
    p_run.add_argument("--ssh-grace-seconds", type=int, default=300, help="Max consecutive SSH outage before aborting (default: 300).")
    p_run.add_argument("--max-hours", type=float, default=None, help="Hard wall-clock ceiling before syncing partial runs and destroying.")
    p_run.add_argument("--max-provision-attempts", type=int, default=1, help="Retry next cheapest offer if provisioning/boot fails.")
    p_run.add_argument("--resume", action="store_true", help="Pass --resume to run-vast-suite.py.")
    p_run.add_argument("--stop-on-error", action="store_true", help="Deprecated no-op (each container runs one model).")
    p_run.add_argument("--keep-instance", action="store_true", help="Do NOT destroy the instance when done.")
    p_run.add_argument("--keep-on-error", action="store_true", help="Do NOT destroy the instance if the run fails.")
    p_run.add_argument("--no-auto-gpu", action="store_true", help="Disable costCampaign auto-picking and use each run's static gpu fallback.")
    p_run.add_argument("--dry-run", action="store_true", help="Validate manifest and show selected offer(s) without renting.")
    p_run.set_defaults(func=cmd_run)

    p_attach = sub.add_parser("attach", help="Reconnect to a running Vast.ai instance, sync artifacts, and destroy on completion.")
    p_attach.add_argument("--instance", type=int, required=True, help="Vast.ai instance ID.")
    p_attach.add_argument("--output-dir", default=str(_REPO_ROOT / "runs"), help="Local directory for synced runs (default: ./runs).")
    p_attach.add_argument("--ssh-key", default=None, help="Path to SSH private key for Vast.ai (default: ~/.ssh/id_ed25519).")
    p_attach.add_argument("--boot-timeout", type=int, default=600, help="Seconds to wait for SSH if still booting (default: 600).")
    p_attach.add_argument("--poll-interval", type=int, default=30, help="Status polling interval in seconds (default: 30).")
    p_attach.add_argument("--ssh-grace-seconds", type=int, default=300, help="Max consecutive SSH outage before aborting (default: 300).")
    p_attach.add_argument("--max-hours", type=float, default=None, help="Hard wall-clock ceiling before syncing partial runs and destroying.")
    p_attach.add_argument("--keep-instance", action="store_true", help="Do NOT destroy the instance when done.")
    p_attach.add_argument("--keep-on-error", action="store_true", help="Do NOT destroy the instance if the suite fails.")
    p_attach.set_defaults(func=cmd_attach)

    p_rec = sub.add_parser(
        "reconcile-costs",
        help="Fetch actual billed Vast.ai charges (/api/v0/charges/) and store them in runs/*/meta.json.",
    )
    p_rec.add_argument("--runs-dir", default=str(_REPO_ROOT / "runs"), help="Directory containing run folders (default: ./runs).")
    p_rec.add_argument("--run", action="append", default=None, help="Filter to specific run directory name(s) (repeatable or comma-separated).")
    p_rec.add_argument("--days", type=float, default=30.0, help="Fallback lookback days when createdAt is missing (default: 30).")
    p_rec.add_argument("--dry-run", action="store_true", help="Print reconciled charges without modifying meta.json.")
    p_rec.set_defaults(func=cmd_reconcile_costs)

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
