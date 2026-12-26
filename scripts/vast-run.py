#!/usr/bin/env python3
"""Local lifecycle orchestrator for running x-space benchmark suites on Vast.ai.

Zero external Python dependencies (stdlib + system ssh/rsync). Lifecycle:
  1. Validate the suite manifest locally (before renting any GPU).
  2. Search Vast.ai offers and select the cheapest matching GPU (or --offer-id).
  3. Create an instance with runtype="ssh" and a secret-free onstart script.
  4. Wait for the instance to boot and accept SSH connections.
  5. Upload suite.json and a 0600 env file (BENCH_IMAGE / HF_TOKEN only;
     VAST_API_KEY is never sent to the remote GPU).
  6. Launch run-vast-suite.py detached with nohup.
  7. Poll suite-status.json and incrementally rsync completed/failed runs into
     --output-dir (default: ./runs).
  8. Always destroy the remote instance and verify billing stopped in finally /
     SIGINT / SIGTERM (unless --keep-instance or --keep-on-error is specified).
"""

from __future__ import annotations

import argparse
import datetime as dt
import importlib.util
import json
import os
import re
import shlex
import signal
import subprocess
import sys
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
DEFAULT_MIN_CUDA = 13.0
DEFAULT_MIN_DRIVER = "580.95.05"
DEFAULT_MIN_RAM_GB = 32.0
DEFAULT_EXCLUDED_COUNTRIES = ("CN",)
BUGGY_DRIVER_MIN = (615, 0, 0)
BUGGY_DRIVER_MAX_EXCL = (615, 71, 9)

TERMINAL_SUITE_STATES = {"completed", "completed_with_errors", "failed"}
SYNCABLE_RUN_STATES = {"completed", "failed"}

_REPO_ROOT = Path(__file__).resolve().parent.parent
_SHUTDOWN_SIGNAL: str | None = None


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


class VastClient:
    def __init__(self, api_key: str, api_base: str = DEFAULT_API_BASE, timeout: int = 30) -> None:
        self.api_key = api_key
        self.api_base = api_base.rstrip("/")
        self.timeout = timeout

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
        req = urllib.request.Request(url, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                raw = resp.read().decode("utf-8", errors="replace")
                return json.loads(raw) if raw.strip() else {}
        except urllib.error.HTTPError as exc:
            body = exc.read().decode("utf-8", errors="replace")[:500]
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
        exclude_countries: tuple[str, ...] = DEFAULT_EXCLUDED_COUNTRIES,
        verified_only: bool = True,
        limit: int = 100,
    ) -> list[dict[str, Any]]:
        if gpu and normalize_gpu_name(gpu) != REQUIRED_GPU_NORM:
            raise ValueError(
                f"This runner is restricted to RTX 5090 (Blackwell sm_120) instances for Basalt (got {gpu!r})."
            )
        query: dict[str, Any] = {
            "limit": limit,
            "type": "on-demand",
            "rentable": {"eq": True},
            "rented": {"eq": False},
            "gpu_name": {"in": ["RTX 5090", "RTX_5090"]},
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
        if min_gpu_ram_gb is not None:
            # Vast.ai /bundles expects gpu_ram in MB
            query["gpu_ram"] = {"gte": int(min_gpu_ram_gb * 1000)}
        if min_ram_gb is not None:
            # Vast.ai /bundles expects cpu_ram in MB
            query["cpu_ram"] = {"gte": int(min_ram_gb * 1000)}

        resp = self._request("POST", "/bundles/", query)
        offers = resp.get("offers", []) if isinstance(resp, dict) else []

        excluded_set = {c.upper() for c in exclude_countries if c.strip()}
        filtered: list[dict[str, Any]] = []
        for offer in offers:
            if not isinstance(offer, dict):
                continue
            offer_gpu = normalize_gpu_name(str(offer.get("gpu_name") or ""))
            if offer_gpu != REQUIRED_GPU_NORM:
                continue
            if excluded_set:
                cc = offer_country_code(offer.get("geolocation"))
                if cc and cc in excluded_set:
                    continue
            count = int(offer.get("num_gpus") or 1)
            per_gpu_mb = float(offer.get("gpu_ram") or 0.0)
            total_vram_mb = per_gpu_mb * count
            if min_gpu_ram_gb is not None and per_gpu_mb < min_gpu_ram_gb * 1000:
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
        return resp

    def list_instances(self) -> list[dict[str, Any]]:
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
        return instances

    def get_instance(self, instance_id: int) -> dict[str, Any] | None:
        for inst in self.list_instances():
            if int(inst.get("id", -1)) == int(instance_id):
                return inst
        return None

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

        if last_err is not None:
            print(f"[vast] Warning: DELETE /instances/{instance_id}/ failed after {retries} attempts: {last_err}", file=sys.stderr, flush=True)

        deadline = time.monotonic() + verify_timeout
        while time.monotonic() < deadline:
            try:
                inst = self.get_instance(instance_id)
            except Exception as exc:
                print(f"[vast] Warning: failed to verify instance {instance_id} removal: {exc}", file=sys.stderr, flush=True)
                time.sleep(2.0)
                continue
            if inst is None:
                return True
            cur_state = str(inst.get("cur_state") or "").lower()
            actual_status = str(inst.get("actual_status") or "").lower()
            if cur_state == "unloaded" or actual_status in ("destroyed", "deleted"):
                return True
            time.sleep(2.0)
        return False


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
            if _SHUTDOWN_SIGNAL is not None:
                raise InterruptedError(f"interrupted by {_SHUTDOWN_SIGNAL}")
            try:
                proc = self.ssh("echo xspace-ssh-ok", timeout=20, check=False)
                if proc.returncode == 0 and "xspace-ssh-ok" in proc.stdout:
                    return
                last_err = (proc.stderr or proc.stdout).strip()
            except Exception as exc:
                last_err = str(exc)
            time.sleep(5)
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
            print(
                f"[vast] Warning: rsync {src} -> {dst} failed (exit {proc.returncode}): {proc.stderr.strip()}",
                file=sys.stderr,
                flush=True,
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
        f"{'Disk':>6}  {'Down':>7}  {'CUDA':>5}  {'Driver':<10}  {'Rel':>5}  {'Loc'}"
    )
    print(header)
    print("-" * len(header))
    for o in offers:
        count = int(o.get("num_gpus") or 1)
        vram_gb = (float(o.get("gpu_ram") or 0.0) * count) / 1000.0
        ram_gb = float(o.get("cpu_ram") or 0.0) / 1000.0 if o.get("cpu_ram") is not None else 0.0
        dph = float(o.get("dph_total") or 0.0)
        disk = float(o.get("disk_space") or 0.0)
        down = float(o.get("inet_down") or 0.0)
        cuda = float(o.get("cuda_max_good") or 0.0)
        driver = str(o.get("driver_version") or "-")[:10]
        rel = float(o.get("reliability") or 0.0)
        loc = str(o.get("geolocation") or o.get("country") or "")
        print(
            f"{int(o.get('id', 0)):>10}  {str(o.get('gpu_name') or ''):<12}  {count:>2}  "
            f"{vram_gb:>5.0f}G  {ram_gb:>4.0f}G  ${dph:>6.3f}  {disk:>5.0f}G  {down:>6.0f}M  "
            f"{cuda:>5.1f}  {driver:<10}  {rel:>5.3f}  {loc}"
        )


def _install_signal_handlers() -> None:
    def handler(signum: int, _frame: Any) -> None:
        global _SHUTDOWN_SIGNAL
        try:
            _SHUTDOWN_SIGNAL = signal.Signals(signum).name
        except ValueError:
            _SHUTDOWN_SIGNAL = str(signum)
        print(f"\n[vast] Caught {_SHUTDOWN_SIGNAL}; cleaning up remote instance...", file=sys.stderr, flush=True)

    signal.signal(signal.SIGINT, handler)
    signal.signal(signal.SIGTERM, handler)


def wait_for_instance_ssh(
    client: VastClient,
    instance_id: int,
    boot_timeout: int,
) -> tuple[str, int, dict[str, Any]]:
    deadline = time.monotonic() + boot_timeout
    last_status = "unknown"
    while time.monotonic() < deadline:
        if _SHUTDOWN_SIGNAL is not None:
            raise InterruptedError(f"interrupted by {_SHUTDOWN_SIGNAL}")
        inst = client.get_instance(instance_id)
        if inst is None:
            raise RuntimeError(f"Instance {instance_id} disappeared during boot")
        actual_status = str(inst.get("actual_status") or "").lower()
        status_msg = str(inst.get("status_msg") or "")
        if actual_status != last_status:
            print(f"[vast] Instance {instance_id} status: {actual_status or 'provisioning'} {status_msg}".strip(), flush=True)
            last_status = actual_status
        if actual_status == "exited":
            raise RuntimeError(f"Instance {instance_id} exited during startup: {status_msg}")
        ssh_host = inst.get("ssh_host")
        ssh_port = inst.get("ssh_port")
        if actual_status == "running" and ssh_host and ssh_port:
            return str(ssh_host), int(ssh_port), inst
        time.sleep(5)
    raise RuntimeError(f"Instance {instance_id} did not reach running+SSH state within {boot_timeout}s (last={last_status})")


def poll_and_sync_suite(
    remote: RemoteRunner,
    output_dir: Path,
    instance_id: int,
    *,
    poll_interval: int = 30,
    ssh_grace_seconds: int = 300,
    max_hours: float | None = None,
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
        if _SHUTDOWN_SIGNAL is not None:
            final_state = "interrupted"
            break
        if max_seconds is not None and (time.monotonic() - start_time) >= max_seconds:
            print(f"[vast] Reached --max-hours ({max_hours}); stopping polling and syncing partial results.", file=sys.stderr, flush=True)
            final_state = "max_hours_exceeded"
            break

        try:
            status, alive = remote.fetch_status()
            last_ssh_ok = time.monotonic()
        except Exception as exc:
            elapsed_down = time.monotonic() - last_ssh_ok
            print(f"[vast] Transient SSH error ({elapsed_down:.0f}s/{ssh_grace_seconds}s): {exc}", file=sys.stderr, flush=True)
            if elapsed_down >= ssh_grace_seconds:
                final_state = "ssh_lost"
                break
            time.sleep(min(poll_interval, 10))
            continue

        if status is not None:
            last_status = status
            runs = status.get("runs") or []
            states = [f"{r.get('name')}={r.get('state')}" for r in runs]
            summary = f"suite={status.get('state')} | " + ", ".join(states)
            if summary != last_summary:
                print(f"[vast] {summary}", flush=True)
                last_summary = summary

            for r in runs:
                run_dir_name = r.get("runDirName")
                if not run_dir_name or run_dir_name in synced:
                    continue
                if r.get("state") in SYNCABLE_RUN_STATES:
                    print(f"[vast] Incrementally syncing {run_dir_name} -> {output_dir / run_dir_name}", flush=True)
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
                print(f"[vast] Remote suite process exited unexpectedly (state={suite_state}).\n{tail}", file=sys.stderr, flush=True)
                final_state = "failed"
            else:
                final_state = suite_state
            break

        if not alive and status is None and (time.monotonic() - start_time) > 15:
            tail = remote.fetch_remote_log_tail()
            print(f"[vast] Remote suite process is not running and wrote no status.\n{tail}", file=sys.stderr, flush=True)
            final_state = "failed"
            break

        time.sleep(poll_interval)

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
        print(f"[vast] Warning: final artifact sync encountered error: {exc}", file=sys.stderr, flush=True)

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
) -> None:
    elapsed_hours = max(0.0, (time.time() - start_epoch) / 3600.0)
    est_cost = elapsed_hours * dph_total if dph_total is not None else None
    if keep:
        print(f"[vast] Keeping instance {instance_id} running (--keep-instance/--keep-on-error). Billing continues!", flush=True)
        print(f"[vast] Destroy later with: python3 scripts/vast-run.py destroy --instance {instance_id}", flush=True)
        return

    print(f"[vast] Destroying instance {instance_id}...", flush=True)
    verified = client.destroy_instance(instance_id)
    if verified:
        remove_active_state(instance_id)
        print(f"[vast] Billing stopped: instance {instance_id} destroyed and verified absent.", flush=True)
    else:
        print(
            f"[vast] WARNING: Could not verify destruction of instance {instance_id}! "
            f"Check immediately: python3 scripts/vast-run.py status",
            file=sys.stderr,
            flush=True,
        )
    cost_str = f" | est. spend: ${est_cost:.3f}" if est_cost is not None else ""
    print(f"[vast] Elapsed: {elapsed_hours:.2f}h{cost_str}", flush=True)
    if synced_runs:
        print(f"[vast] Downloaded runs in {output_dir}: {', '.join(synced_runs)}", flush=True)


def add_search_args(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("--gpu", default=REQUIRED_GPU, help=f"GPU model (locked to {REQUIRED_GPU} for Basalt).")
    parser.add_argument("--num-gpus", type=int, default=1, help="Exact GPU count (default: 1).")
    parser.add_argument("--min-gpus", type=int, default=None, help="Minimum GPU count (overrides --num-gpus).")
    parser.add_argument("--min-gpu-ram", type=float, default=None, help="Minimum VRAM per GPU in GB.")
    parser.add_argument("--min-vram", type=float, default=None, help="Minimum total VRAM across all GPUs in GB.")
    parser.add_argument("--min-ram", type=float, default=DEFAULT_MIN_RAM_GB, help=f"Minimum host system RAM in GB (default: {int(DEFAULT_MIN_RAM_GB)}).")
    parser.add_argument("--max-dph", type=float, default=None, help="Maximum total $/hr (client-side filter).")
    parser.add_argument("--disk", type=float, default=120.0, help="Required disk space in GB (default: 120).")
    parser.add_argument("--min-cuda", type=float, default=DEFAULT_MIN_CUDA, help=f"Minimum supported CUDA version (default: {DEFAULT_MIN_CUDA}).")
    parser.add_argument("--min-driver", default=DEFAULT_MIN_DRIVER, help=f"Minimum NVIDIA driver version (default: {DEFAULT_MIN_DRIVER}).")
    parser.add_argument("--min-inet-down", type=float, default=200.0, help="Minimum download Mbps (default: 200).")
    parser.add_argument("--min-reliability", type=float, default=0.95, help="Minimum host reliability 0..1 (default: 0.95).")
    parser.add_argument("--exclude-country", default=",".join(DEFAULT_EXCLUDED_COUNTRIES), help="Comma-separated 2-letter country codes to exclude (default: CN; pass '' to disable).")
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
        exclude_countries=exclude_countries,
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


def cmd_run(args: argparse.Namespace) -> int:
    suite_mod = _load_suite_module()
    suite_path = Path(args.suite).resolve()
    try:
        _, specs = suite_mod.load_and_validate_suite(suite_path)
    except Exception as exc:
        print(f"Suite validation failed before renting GPU: {exc}", file=sys.stderr)
        return 2

    output_dir = Path(args.output_dir).resolve()
    output_dir.mkdir(parents=True, exist_ok=True)
    image = args.image or default_image()
    label = args.label or f"x-space-{int(time.time())}"
    suite_text = suite_path.read_text(encoding="utf-8")
    ssh_key = args.ssh_key or default_ssh_key()
    hf_token, hf_token_source = load_hf_token(args.hf_token_file)
    if any(s.get("hfRepo") for s in specs) and not hf_token:
        print(
            "[vast] Warning: no HF token found (checked --hf-token-file, HF_TOKEN, ~/HF_VAST); "
            "downloads will be unauthenticated.",
            file=sys.stderr,
            flush=True,
        )

    api_key = load_api_key(args.api_key_file)
    client = VastClient(api_key, args.api_base)

    if args.offer_id is not None:
        selected_offers = [{"id": args.offer_id, "gpu_name": "explicit", "dph_total": None}]
    else:
        exclude_countries = tuple(c.strip().upper() for c in (args.exclude_country or "").split(",") if c.strip())
        selected_offers = client.search_offers(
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
            exclude_countries=exclude_countries,
            verified_only=not args.unverified,
            limit=args.limit,
        )
        if not selected_offers:
            print("No matching Vast.ai RTX 5090 offers found.", file=sys.stderr)
            return 1

    if args.dry_run:
        offer = selected_offers[0]
        print(json.dumps({
            "dryRun": True,
            "image": image,
            "label": label,
            "diskGb": args.disk,
            "sshKey": ssh_key,
            "hfTokenSource": hf_token_source,
            "suiteRuns": [s["name"] for s in specs],
            "selectedOffer": {
                "id": offer.get("id"),
                "gpu_name": offer.get("gpu_name"),
                "num_gpus": offer.get("num_gpus"),
                "gpu_ram": offer.get("gpu_ram"),
                "cpu_ram": offer.get("cpu_ram"),
                "driver_version": offer.get("driver_version"),
                "cuda_max_good": offer.get("cuda_max_good"),
                "dph_total": offer.get("dph_total"),
            },
            "onstart": MINIMAL_ONSTART,
            "remoteEnvKeys": sorted(["BENCH_IMAGE", *(["HF_TOKEN"] if hf_token else [])]),
        }, indent=2))
        return 0

    _install_signal_handlers()
    attempts = min(max(1, args.max_provision_attempts), len(selected_offers))
    instance_id: int | None = None
    dph_total: float | None = None
    start_epoch = time.time()
    ssh_host = ""
    ssh_port = 0

    for attempt in range(attempts):
        offer = selected_offers[attempt]
        offer_id = int(offer["id"])
        dph_total = float(offer["dph_total"]) if offer.get("dph_total") is not None else None
        print(f"[vast] Provisioning attempt {attempt + 1}/{attempts}: offer={offer_id} gpu={offer.get('gpu_name')} dph={dph_total}", flush=True)
        created = client.create_instance(
            offer_id=offer_id,
            image=image,
            disk_gb=args.disk,
            label=label,
            onstart=MINIMAL_ONSTART,
        )
        instance_id = int(created["new_contract"])
        start_epoch = time.time()
        save_active_state(instance_id, {
            "instanceId": instance_id,
            "offerId": offer_id,
            "image": image,
            "label": label,
            "dphTotal": dph_total,
            "createdAt": utc_now(),
            "outputDir": str(output_dir),
            "suite": str(suite_path),
        })
        print(f"[vast] Created instance {instance_id}", flush=True)
        try:
            ssh_host, ssh_port, _ = wait_for_instance_ssh(client, instance_id, args.boot_timeout)
            break
        except Exception as exc:
            print(f"[vast] Boot failed on instance {instance_id}: {exc}", file=sys.stderr, flush=True)
            keep_this = args.keep_instance or (args.keep_on_error and attempt == attempts - 1)
            teardown_instance(
                client,
                instance_id,
                keep=keep_this,
                start_epoch=start_epoch,
                dph_total=dph_total,
                synced_runs=[],
                output_dir=output_dir,
            )
            instance_id = None
            if attempt == attempts - 1 or _SHUTDOWN_SIGNAL is not None:
                return 1

    assert instance_id is not None
    final_state = "failed"
    synced_runs: list[str] = []
    try:
        remote = RemoteRunner(ssh_host, ssh_port, ssh_key=ssh_key)
        print(f"[vast] Waiting for SSH at root@{ssh_host}:{ssh_port}...", flush=True)
        remote.wait_ready(timeout_seconds=min(args.boot_timeout, 180))
        env_text = build_remote_env_content(image, hf_token=hf_token)
        remote.upload_suite_and_env(suite_text, env_text)
        remote.start_detached_suite(resume=args.resume, stop_on_error=args.stop_on_error)
        print(f"[vast] Started detached suite on instance {instance_id}.", flush=True)
        final_state, synced_runs, _ = poll_and_sync_suite(
            remote,
            output_dir,
            instance_id,
            poll_interval=args.poll_interval,
            ssh_grace_seconds=args.ssh_grace_seconds,
            max_hours=args.max_hours,
        )
    except Exception as exc:
        print(f"[vast] Error during remote run on instance {instance_id}: {exc}", file=sys.stderr, flush=True)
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

    print(f"[vast] Final suite state: {final_state}", flush=True)
    return 0 if final_state == "completed" else 1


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

    p_run = sub.add_parser("run", help="Rent a GPU, run a benchmark suite, sync artifacts, and destroy.")
    add_search_args(p_run)
    p_run.add_argument("--suite", required=True, help="Path to suite JSON manifest.")
    p_run.add_argument("--offer-id", type=int, default=None, help="Explicit Vast.ai offer ID (skips search).")
    p_run.add_argument("--image", default=None, help="Container image (default: ghcr.io/xpid-dev/x-space-vast:<BENCH_VERSION>).")
    p_run.add_argument("--label", default=None, help="Instance label on Vast.ai.")
    p_run.add_argument("--output-dir", default=str(_REPO_ROOT / "runs"), help="Local directory for synced runs (default: ./runs).")
    p_run.add_argument("--ssh-key", default=None, help="Path to SSH private key for Vast.ai (default: ~/.ssh/id_ed25519).")
    p_run.add_argument("--hf-token-file", default=None, help="File containing Hugging Face token (fallback: HF_TOKEN env, ~/HF_VAST).")
    p_run.add_argument("--boot-timeout", type=int, default=1200, help="Seconds to wait for instance boot & SSH (default: 1200).")
    p_run.add_argument("--poll-interval", type=int, default=30, help="Status polling interval in seconds (default: 30).")
    p_run.add_argument("--ssh-grace-seconds", type=int, default=300, help="Max consecutive SSH outage before aborting (default: 300).")
    p_run.add_argument("--max-hours", type=float, default=None, help="Hard wall-clock ceiling before syncing partial runs and destroying.")
    p_run.add_argument("--max-provision-attempts", type=int, default=1, help="Retry next cheapest offer if provisioning/boot fails.")
    p_run.add_argument("--resume", action="store_true", help="Pass --resume to run-vast-suite.py.")
    p_run.add_argument("--stop-on-error", action="store_true", help="Pass --stop-on-error to run-vast-suite.py.")
    p_run.add_argument("--keep-instance", action="store_true", help="Do NOT destroy the instance when done.")
    p_run.add_argument("--keep-on-error", action="store_true", help="Do NOT destroy the instance if the suite fails.")
    p_run.add_argument("--dry-run", action="store_true", help="Validate suite and show selected offer without renting.")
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
