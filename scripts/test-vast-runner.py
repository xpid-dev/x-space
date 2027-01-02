#!/usr/bin/env python3
"""Offline behavioral tests for --runtime local, local E2E preflight, suite, and Vast runners.

Uses only Python stdlib, temp directories, localhost mock HTTP servers, and
shimmed hf/basalt/ssh/rsync binaries so everything runs fast with zero network or GPU.
"""

from __future__ import annotations

import argparse
import http.server
import importlib.util
import json
import os
import shlex
import shutil
import socket
import socketserver
import stat
import subprocess
import sys
import tempfile
import textwrap
import threading
import unittest
from pathlib import Path
from typing import Any
from unittest import mock

REPO_ROOT = Path(__file__).resolve().parent.parent
SCRIPTS_DIR = REPO_ROOT / "scripts"
RUN_BENCH = SCRIPTS_DIR / "run-bench.sh"
RUN_LOCAL_E2E = SCRIPTS_DIR / "run-local-e2e.py"
RUN_SUITE = SCRIPTS_DIR / "run-vast-suite.py"
VAST_RUN = SCRIPTS_DIR / "vast-run.py"
COST_MATRIX = SCRIPTS_DIR / "run-vast-cost-matrix.py"


def load_module(name: str, path: Path) -> Any:
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def write_executable(path: Path, content: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(textwrap.dedent(content), encoding="utf-8")
    path.chmod(path.stat().st_mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def make_fake_opt_dir(
    root: Path,
    version: str = "v4",
    revision: str = "abcdef1234567890abcdef1234567890abcdef12",
) -> Path:
    opt = root / "opt"
    (opt / "starter").mkdir(parents=True)
    (opt / "starter" / "package.json").write_text('{"name":"fixture"}\n', encoding="utf-8")
    (opt / "docs").mkdir(parents=True)
    (opt / "docs" / "1-overview.md").write_text("# Overview\n", encoding="utf-8")
    (opt / "pi-config" / "skills" / "demo").mkdir(parents=True)
    (opt / "pi-config" / "AGENTS.md").write_text("# Agents\n", encoding="utf-8")
    (opt / "pi-config" / "skills" / "demo" / "SKILL.md").write_text(
        "Pinned from will/docs.wiki@b2810de\n",
        encoding="utf-8",
    )
    (opt / "bench-scripts").mkdir(parents=True)
    (opt / "bench-image-meta.json").write_text(
        json.dumps(
            {
                "benchVersion": version,
                "imageRevision": revision,
                "variant": "vast-cuda",
                "engine": "basalt",
                "basaltVersion": "v0.11.0",
            }
        ),
        encoding="utf-8",
    )
    shutil.copy2(RUN_BENCH, opt / "bench-scripts" / "run-bench.sh")

    write_executable(
        opt / "bench-scripts" / "run-milestone.sh",
        """\
        #!/usr/bin/env bash
        set -euo pipefail
        mkdir -p "${BENCH_MILESTONE_OUT}" "${BENCH_SESSIONS_DIR}"
        echo "m${BENCH_MILESTONE} model=${BENCH_MODEL_ID} apiKey=${MODEL_API_KEY:-unset}" >> "${BENCH_WORKSPACE_DIR}/milestones.txt"
        echo '{"type":"message","role":"assistant"}' > "${BENCH_SESSIONS_DIR}/m${BENCH_MILESTONE}.jsonl"
        cat > "${BENCH_MILESTONE_OUT}/checks.json" <<JSON
        {"milestone": ${BENCH_MILESTONE}, "piExitCode": 0, "check": 0, "lint": 0, "test": 0, "build": 0}
        JSON
        exit 0
        """,
    )
    write_executable(
        opt / "bench-scripts" / "collect-evidence.sh",
        """\
        #!/usr/bin/env bash
        set -euo pipefail
        EVAL_OUT="$3"
        mkdir -p "${EVAL_OUT}/logs" "${EVAL_OUT}/screenshots"
        echo '{"allGatesPassed": true}' > "${EVAL_OUT}/summary.json"
        """,
    )
    return opt


class MockVastState:
    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.offers: list[dict[str, Any]] = [
            {
                "id": 101,
                "gpu_name": "RTX 4090",
                "num_gpus": 1,
                "gpu_ram": 24576,
                "cpu_ram": 64000,
                "dph_total": 0.30,
                "disk_space": 200,
                "inet_down": 800,
                "cuda_max_good": 13.0,
                "driver_version": "580.95.05",
                "reliability": 0.99,
                "geolocation": "US",
            },
            {
                "id": 102,
                "machine_id": 3001,
                "gpu_name": "RTX_5090",
                "num_gpus": 1,
                "gpu_ram": 32768,
                "cpu_ram": 64000,
                "dph_total": 0.52,
                "disk_space": 200,
                "inet_down": 900,
                "cuda_max_good": 13.0,
                "driver_version": "580.95.05",
                "reliability": 0.99,
                "geolocation": "DE",
            },
            {
                "id": 103,
                "gpu_name": "RTX 5090",
                "num_gpus": 1,
                "gpu_ram": 32768,
                "cpu_ram": 64000,
                "dph_total": 0.41,
                "disk_space": 200,
                "inet_down": 900,
                "cuda_max_good": 13.0,
                "driver_version": "615.70.00",  # buggy 615.<71.09
                "reliability": 0.99,
                "geolocation": "FR",
            },
            {
                "id": 104,
                "gpu_name": "RTX 5090",
                "num_gpus": 1,
                "gpu_ram": 32768,
                "cpu_ram": 64000,
                "dph_total": 0.40,
                "disk_space": 200,
                "inet_down": 900,
                "cuda_max_good": 13.0,
                "driver_version": "575.64.03",  # below 580.95.05
                "reliability": 0.99,
                "geolocation": "NL",
            },
            {
                "id": 105,
                "machine_id": 3002,
                "gpu_name": "RTX 5090",
                "num_gpus": 1,
                "gpu_ram": 32768,
                "cpu_ram": 64000,
                "dph_total": 0.60,
                "disk_space": 200,
                "inet_down": 900,
                "cuda_max_good": 13.1,
                "driver_version": "615.71.09",  # fixed 615.71.09
                "reliability": 0.99,
                "geolocation": "SE",
            },
            {
                "id": 106,
                "gpu_name": "RTX 5090",
                "num_gpus": 1,
                "gpu_ram": 32768,
                "cpu_ram": 16000,  # below 32GB default min_ram
                "dph_total": 0.35,
                "disk_space": 200,
                "inet_down": 900,
                "cuda_max_good": 13.0,
                "driver_version": "580.95.05",
                "reliability": 0.99,
                "geolocation": "PL",
            },
            {
                "id": 107,
                "gpu_name": "RTX 5090",
                "num_gpus": 1,
                "gpu_ram": 32768,
                "cpu_ram": 64000,
                "dph_total": 0.36,
                "disk_space": 200,
                "inet_down": 900,
                "cuda_max_good": 12.8,  # below CUDA 13.0
                "driver_version": "580.95.05",
                "reliability": 0.99,
                "geolocation": "CA",
            },
            {
                "id": 108,
                "gpu_name": "RTX 5090D",
                "num_gpus": 1,
                "gpu_ram": 32768,
                "cpu_ram": 64000,
                "dph_total": 0.31,
                "disk_space": 200,
                "inet_down": 900,
                "cuda_max_good": 13.0,
                "driver_version": "580.95.05",
                "reliability": 0.99,
                "geolocation": "SG",
            },
            {
                "id": 109,
                "gpu_name": "A100_SXM4",
                "num_gpus": 1,
                "gpu_ram": 81920,
                "cpu_ram": 128000,
                "dph_total": 1.40,
                "disk_space": 300,
                "inet_down": 1000,
                "cuda_max_good": 13.0,
                "driver_version": "580.95.05",
                "reliability": 0.995,
                "geolocation": "NL",
            },
            {
                "id": 110,
                "machine_id": 3009,
                "gpu_name": "RTX 5090",
                "num_gpus": 1,
                "gpu_ram": 32768,
                "cpu_ram": 64000,
                "dph_total": 0.32,
                "disk_space": 200,
                "inet_down": 900,
                "cuda_max_good": 13.0,
                "driver_version": "580.95.05",
                "reliability": 0.99,
                "geolocation": "China, CN",
            },
            {
                "id": 111,
                "machine_id": 3003,
                "host_id": 4003,
                "gpu_name": "RTX 5090",
                "num_gpus": 1,
                "gpu_ram": 32768,
                "cpu_ram": 128000,
                "cpu_name": "AMD Ryzen 9 9950X 16-Core Processor",
                "cpu_cores": 32,
                "cpu_cores_effective": 32.0,
                "mobo_name": "ROG CROSSHAIR X870E HERO",
                "pci_gen": 5.0,
                "gpu_lanes": 16,
                "pcie_bw": 50.6,
                "dph_base": 0.640,
                "dph_total": 0.65,
                "storage_cost": 0.20,
                "inet_down_cost": 0.0026,
                "disk_space": 250,
                "inet_down": 950,
                "cuda_max_good": 13.0,
                "driver_version": "580.95.05",
                "reliability": 0.99,
                "verification": "verified",
                "geolocation": "US",
            },
            # 8GB RTX 5060 Ti (must be filtered out by default 15.5GB VRAM minimum)
            {
                "id": 201,
                "machine_id": 3101,
                "host_id": 4101,
                "gpu_name": "RTX 5060 Ti",
                "num_gpus": 1,
                "gpu_ram": 8192,
                "cpu_ram": 64000,
                "cpu_name": "AMD Ryzen 7 7800X3D",
                "cpu_cores": 16,
                "cpu_cores_effective": 16.0,
                "mobo_name": "B650E",
                "pci_gen": 5.0,
                "gpu_lanes": 8,
                "pcie_bw": 25.0,
                "dph_base": 0.110,
                "dph_total": 0.112,
                "storage_cost": 0.20,
                "inet_down_cost": 0.0026,
                "disk_space": 200,
                "inet_down": 800,
                "cuda_max_good": 13.2,
                "driver_version": "595.91.07",
                "reliability": 0.99,
                "verification": "verified",
                "geolocation": "US",
            },
            # 16GB RTX 5060 Ti with broken PCIe (must be filtered by --min-pcie-bw 10)
            {
                "id": 202,
                "machine_id": 3102,
                "host_id": 4102,
                "gpu_name": "RTX 5060 Ti",
                "num_gpus": 1,
                "gpu_ram": 16384,
                "cpu_ram": 64000,
                "cpu_name": "Xeon E5-2683 v4",
                "cpu_cores": 64,
                "cpu_cores_effective": 16.0,
                "mobo_name": "X10DRG-Q",
                "pci_gen": 3.0,
                "gpu_lanes": 8,
                "pcie_bw": 6.6,
                "dph_base": 0.150,
                "dph_total": 0.155,
                "storage_cost": 0.20,
                "inet_down_cost": 0.0026,
                "disk_space": 200,
                "inet_down": 800,
                "cuda_max_good": 13.2,
                "driver_version": "595.91.07",
                "reliability": 0.99,
                "verification": "verified",
                "geolocation": "US",
            },
            # Two qualifying 16GB RTX 5060 Ti offers on distinct machines/hosts
            {
                "id": 203,
                "machine_id": 3103,
                "host_id": 4103,
                "gpu_name": "RTX 5060 Ti",
                "num_gpus": 1,
                "gpu_ram": 16384,
                "cpu_ram": 64000,
                "cpu_name": "Core Ultra 9 285K",
                "cpu_cores": 24,
                "cpu_cores_effective": 12.0,
                "mobo_name": "ProArt Z890-CREATOR WIFI",
                "pci_gen": 5.0,
                "gpu_lanes": 8,
                "pcie_bw": 25.4,
                "dph_base": 0.187,
                "dph_total": 0.188,
                "storage_cost": 0.07,
                "inet_down_cost": 0.0026,
                "disk_space": 200,
                "inet_down": 900,
                "cuda_max_good": 13.2,
                "driver_version": "595.91.07",
                "reliability": 0.998,
                "verification": "verified",
                "geolocation": "US",
            },
            {
                "id": 204,
                "machine_id": 3104,
                "host_id": 4104,
                "gpu_name": "RTX 5060 Ti",
                "num_gpus": 1,
                "gpu_ram": 16384,
                "cpu_ram": 86000,
                "cpu_name": "AMD EPYC 7402 24-Core Processor",
                "cpu_cores": 48,
                "cpu_cores_effective": 16.0,
                "mobo_name": "ROMED8-2T",
                "pci_gen": 4.0,
                "gpu_lanes": 8,
                "pcie_bw": 13.5,
                "dph_base": 0.195,
                "dph_total": 0.197,
                "storage_cost": 0.20,
                "inet_down_cost": 0.0130,
                "disk_space": 200,
                "inet_down": 900,
                "cuda_max_good": 13.2,
                "driver_version": "595.91.07",
                "reliability": 0.995,
                "verification": "verified",
                "geolocation": "DE",
            },
            # Qualifying RTX 5070 Ti & RTX 5080 offers
            {
                "id": 205,
                "machine_id": 3201,
                "host_id": 4201,
                "gpu_name": "RTX 5070 Ti",
                "num_gpus": 1,
                "gpu_ram": 16384,
                "cpu_ram": 64000,
                "cpu_name": "AMD Ryzen 5 7500F 6-Core Processor",
                "cpu_cores": 12,
                "cpu_cores_effective": 12.0,
                "mobo_name": "B850M DS3H",
                "pci_gen": 5.0,
                "gpu_lanes": 16,
                "pcie_bw": 50.7,
                "dph_base": 0.200,
                "dph_total": 0.202,
                "storage_cost": 0.20,
                "inet_down_cost": 0.0026,
                "disk_space": 200,
                "inet_down": 900,
                "cuda_max_good": 13.2,
                "driver_version": "595.91.07",
                "reliability": 0.987,
                "verification": "verified",
                "geolocation": "CA",
            },
            {
                "id": 206,
                "machine_id": 3301,
                "host_id": 4301,
                "gpu_name": "RTX 5080",
                "num_gpus": 1,
                "gpu_ram": 16384,
                "cpu_ram": 64000,
                "cpu_name": "Core Ultra 5 250KF Plus",
                "cpu_cores": 18,
                "cpu_cores_effective": 18.0,
                "mobo_name": "H810M-X Gen5",
                "pci_gen": 5.0,
                "gpu_lanes": 16,
                "pcie_bw": 46.6,
                "dph_base": 0.313,
                "dph_total": 0.316,
                "storage_cost": 0.20,
                "inet_down_cost": 0.0026,
                "disk_space": 200,
                "inet_down": 900,
                "cuda_max_good": 13.2,
                "driver_version": "595.91.07",
                "reliability": 0.997,
                "verification": "verified",
                "geolocation": "KR",
            },
        ]
        self.instances: dict[int, dict[str, Any]] = {}
        self.next_id = 5000
        self.requests: list[tuple[str, str, Any]] = []
        self.create_payloads: list[dict[str, Any]] = []
        self.deleted_ids: list[int] = []
        self.boot_polls = 0
        self.fail_boot_for_offer: set[int] = set()
        self.rate_limit_get_remaining = 0
        self.rate_limit_retry_after = 0.1


class MockVastHandler(http.server.BaseHTTPRequestHandler):
    state: MockVastState

    def log_message(self, _format: str, *_args: Any) -> None:
        return

    def _send_json(self, status: int, body: dict[str, Any]) -> None:
        raw = json.dumps(body).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def _read_json(self) -> dict[str, Any]:
        length = int(self.headers.get("Content-Length") or "0")
        if length <= 0:
            return {}
        return json.loads(self.rfile.read(length).decode("utf-8"))

    def do_POST(self) -> None:
        body = self._read_json()
        with self.state.lock:
            self.state.requests.append(("POST", self.path, body))
            if self.path.rstrip("/") == "/bundles":
                min_ram = (body.get("gpu_ram") or {}).get("gte")
                offers = [
                    o for o in self.state.offers
                    if min_ram is None or o["gpu_ram"] >= min_ram
                ]
                self._send_json(200, {"offers": offers})
                return
        self._send_json(404, {"error": "not found"})

    def do_PUT(self) -> None:
        body = self._read_json()
        with self.state.lock:
            self.state.requests.append(("PUT", self.path, body))
            if self.path.startswith("/asks/"):
                offer_id = int(self.path.strip("/").split("/")[1])
                self.state.create_payloads.append(body)
                inst_id = self.state.next_id
                self.state.next_id += 1
                offer = next((o for o in self.state.offers if o["id"] == offer_id), self.state.offers[0])
                status = "exited" if offer_id in self.state.fail_boot_for_offer else "loading"
                self.state.instances[inst_id] = {
                    "id": inst_id,
                    "offer_id": offer_id,
                    "label": body.get("label"),
                    "gpu_name": offer["gpu_name"],
                    "dph_total": offer["dph_total"],
                    "actual_status": status,
                    "cur_state": "running",
                    "ssh_host": "mock-host.vast.test",
                    "ssh_port": 22000 + inst_id,
                }
                self._send_json(200, {"success": True, "new_contract": inst_id})
                return
        self._send_json(404, {"error": "not found"})

    def do_GET(self) -> None:
        with self.state.lock:
            self.state.requests.append(("GET", self.path, None))
            if self.path.startswith("/api/v1/instances"):
                if self.state.rate_limit_get_remaining > 0:
                    self.state.rate_limit_get_remaining -= 1
                    self._send_json(429, {
                        "error": "HTTPTooManyRequests",
                        "msg": "API requests too frequent",
                        "retry_after": self.state.rate_limit_retry_after,
                        "limit": 10.0,
                        "remaining": 0,
                    })
                    return
                self.state.boot_polls += 1
                for inst in self.state.instances.values():
                    if inst["actual_status"] == "loading":
                        inst["actual_status"] = "running"
                self._send_json(200, {"success": True, "instances": list(self.state.instances.values()), "next_token": None})
                return
            if self.path.rstrip("/") == "/instances":
                self._send_json(410, {"success": False, "error": "deprecated_endpoint", "msg": "/api/v0/instances/ is deprecated. Use /api/v1/instances/ instead."})
                return
        self._send_json(404, {"error": "not found"})

    def do_DELETE(self) -> None:
        with self.state.lock:
            self.state.requests.append(("DELETE", self.path, None))
            if self.path.startswith("/instances/"):
                inst_id = int(self.path.strip("/").split("/")[1])
                self.state.deleted_ids.append(inst_id)
                if inst_id in self.state.instances:
                    del self.state.instances[inst_id]
                    self._send_json(200, {"success": True})
                    return
                self._send_json(404, {"error": "not found"})
                return
        self._send_json(404, {"error": "not found"})


class ReusableTCPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    allow_reuse_address = True
    daemon_threads = True


class LocalRuntimeTests(unittest.TestCase):
    def test_run_bench_local_runtime(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            opt = make_fake_opt_dir(root)
            models_file = root / "models.json"
            models_file.write_text(
                json.dumps({
                    "providers": {
                        "local": {
                            "baseUrl": "http://127.0.0.1:8001/v1",
                            "api": "openai-completions",
                            "apiKey": "secret-literal-key",
                            "models": [{"id": "test-model", "contextWindow": 262144, "maxTokens": 32768}],
                        }
                    }
                }),
                encoding="utf-8",
            )
            run_dir = root / "run-out"
            env = dict(os.environ)
            env["BENCH_OPT_DIR"] = str(opt)
            env["BENCH_IMAGE"] = "ghcr.io/xpid-dev/x-space-vast:v4-abcdef1"
            proc = subprocess.run(
                [
                    "bash", str(RUN_BENCH),
                    "--runtime", "local",
                    "--models", str(models_file),
                    "--run-dir", str(run_dir),
                    "--only", "1",
                    "--thinking", "low",
                ],
                env=env,
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(proc.returncode, 0, f"stderr:\n{proc.stderr}\nstdout:\n{proc.stdout}")

            meta = json.loads((run_dir / "meta.json").read_text(encoding="utf-8"))
            self.assertEqual(meta["runtime"], "local")
            self.assertEqual(meta["benchVersion"], "v4")
            self.assertEqual(meta["harnessCommit"], "abcdef1234567890abcdef1234567890abcdef12")
            self.assertEqual(meta["harnessCommitShort"], "abcdef1")
            self.assertFalse(meta["harnessDirty"])
            self.assertEqual(meta["image"], "ghcr.io/xpid-dev/x-space-vast:v4-abcdef1")
            self.assertEqual(meta["docsWikiRevision"], "b2810de")
            self.assertIsNotNone(meta["completedAt"])

            sanitized = json.loads((run_dir / "models.sanitized.json").read_text(encoding="utf-8"))
            self.assertEqual(sanitized["providers"]["local"]["apiKey"], "[REDACTED]")

            self.assertTrue((run_dir / "eval" / "summary.json").is_file())
            self.assertIn("m1 model=test-model", (run_dir / "app" / "milestones.txt").read_text(encoding="utf-8"))
            tags = subprocess.check_output(["git", "-C", str(run_dir / "app"), "tag"], text=True).splitlines()
            self.assertIn("seed", tags)
            self.assertIn("milestone-1", tags)

    def test_run_bench_local_runtime_preserves_model_api_key_placeholder(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            opt = make_fake_opt_dir(root)
            models_file = root / "models.json"
            models_file.write_text(
                json.dumps({
                    "providers": {
                        "basalt": {
                            "baseUrl": "http://127.0.0.1:8001/v1",
                            "api": "openai-completions",
                            "apiKey": "${MODEL_API_KEY}",
                            "models": [{"id": "Qwen4-35B-A3B-NVFP4", "contextWindow": 262144, "maxTokens": 32768}],
                        }
                    }
                }),
                encoding="utf-8",
            )
            run_dir = root / "run-out"
            env = dict(os.environ)
            env.pop("MODEL_API_KEY", None)
            env["BENCH_OPT_DIR"] = str(opt)
            env["BENCH_IMAGE"] = "ghcr.io/xpid-dev/x-space-vast:v4-abcdef1"
            proc = subprocess.run(
                [
                    "bash", str(RUN_BENCH),
                    "--runtime", "local",
                    "--models", str(models_file),
                    "--run-dir", str(run_dir),
                    "--only", "1",
                    "--thinking", "low",
                ],
                env=env,
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(proc.returncode, 0, f"stderr:\n{proc.stderr}\nstdout:\n{proc.stdout}")
            milestones_txt = (run_dir / "app" / "milestones.txt").read_text(encoding="utf-8")
            self.assertIn("m1 model=Qwen4-35B-A3B-NVFP4 apiKey=local", milestones_txt)


class LocalE2ETests(unittest.TestCase):
    def setUp(self) -> None:
        self.mod = load_module("run_local_e2e", RUN_LOCAL_E2E)

    def test_helpers_generate_uniform_local_model_config(self) -> None:
        self.assertEqual(
            self.mod.normalize_base_url("http://192.168.1.144:8003"),
            "http://192.168.1.144:8003/v1",
        )
        self.assertEqual(
            self.mod.normalize_base_url("http://192.168.1.144:8003/v1/"),
            "http://192.168.1.144:8003/v1",
        )
        with self.assertRaises(self.mod.LocalE2EError):
            self.mod.normalize_base_url("not-a-url")
        self.assertEqual(self.mod.slugify_model_id("Qwen4-35B-A3B-oQ5e-mtp"), "qwen4-35b-a3b-oq5e-mtp")

        cfg = self.mod.build_models_config(
            provider="local",
            base_url="http://192.168.1.144:8003/v1",
            model_id="Qwen4-35B-A3B-oQ5e-mtp",
            model_name="Qwen4 local",
            context_window=262144,
            max_tokens=32768,
        )
        provider = cfg["providers"]["local"]
        self.assertEqual(provider["baseUrl"], "http://192.168.1.144:8003/v1")
        self.assertEqual(provider["apiKey"], "${MODEL_API_KEY}")
        model = provider["models"][0]
        self.assertEqual(model["id"], "Qwen4-35B-A3B-oQ5e-mtp")
        self.assertEqual(model["contextWindow"], 262144)
        self.assertEqual(model["maxTokens"], 32768)
        self.assertEqual(model["samplingParams"]["top_k"], 20)
        self.assertEqual(model["samplingParams"]["temperature"], 1.0)

    def test_cli_preflight_dispatch_and_secret_handling(self) -> None:
        secret = "local-secret-value"
        model_id = "Qwen4-35B-A3B-oQ5e-mtp"
        requests_seen: list[tuple[str, str, str | None]] = []

        class Handler(http.server.BaseHTTPRequestHandler):
            def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
                return

            def _json(self, code: int, payload: Any) -> None:
                body = json.dumps(payload).encode("utf-8")
                self.send_response(code)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def do_GET(self) -> None:  # noqa: N802
                requests_seen.append(("GET", self.path, self.headers.get("Authorization")))
                if self.path == "/v1/models":
                    self._json(200, {
                        "object": "list",
                        "data": [{"id": model_id, "max_model_len": 262144}],
                    })
                else:
                    self._json(404, {"error": "not found"})

            def do_POST(self) -> None:  # noqa: N802
                length = int(self.headers.get("Content-Length", "0"))
                self.rfile.read(length)
                requests_seen.append(("POST", self.path, self.headers.get("Authorization")))
                if self.path == "/v1/chat/completions":
                    self._json(200, {"choices": [{"message": {"role": "assistant", "content": "ok"}}]})
                else:
                    self._json(404, {"error": "not found"})

        server = ReusableTCPServer(("127.0.0.1", 0), Handler)
        port = server.server_address[1]
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            with tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp)
                scripts = root / "scripts"
                scripts.mkdir(parents=True)
                shutil.copy2(RUN_LOCAL_E2E, scripts / "run-local-e2e.py")
                (root / "BENCH_VERSION").write_text("v4\n", encoding="utf-8")
                (scripts / "run-bench.sh").write_text(
                    textwrap.dedent(
                        """\
                        #!/usr/bin/env bash
                        set -euo pipefail
                        printf '%s\\n' "$@" > "${RUN_BENCH_ARGS_LOG}"
                        printf '%s\\n' "${MODEL_API_KEY:-unset}" > "${RUN_BENCH_ENV_LOG}"
                        cp "$2" "${RUN_BENCH_MODELS_COPY}"
                        echo fake-run-bench
                        """
                    ),
                    encoding="utf-8",
                )
                (scripts / "run-bench.sh").chmod(0o755)
                bin_dir = root / "bin"
                bin_dir.mkdir()
                podman_log = root / "podman.log"
                write_executable(
                    bin_dir / "podman",
                    f"""\
                    #!/usr/bin/env bash
                    printf '%s\\n' "$*" >> {shlex.quote(str(podman_log))}
                    if [ "${{1:-}}" = "image" ] && [ "${{2:-}}" = "inspect" ]; then exit 0; fi
                    if [ "${{1:-}}" = "run" ]; then echo "container preflight ok"; exit 0; fi
                    exit 0
                    """,
                )
                args_log = root / "run-bench-args.log"
                env_log = root / "run-bench-env.log"
                models_copy = root / "models-copy.json"
                env = dict(os.environ)
                env.update(
                    {
                        "PATH": f"{bin_dir}:{env.get('PATH', '')}",
                        "LOCAL_MODEL_API_KEY": secret,
                        "RUN_BENCH_ARGS_LOG": str(args_log),
                        "RUN_BENCH_ENV_LOG": str(env_log),
                        "RUN_BENCH_MODELS_COPY": str(models_copy),
                    }
                )
                base = [
                    sys.executable,
                    str(scripts / "run-local-e2e.py"),
                    "--base-url",
                    f"http://127.0.0.1:{port}",
                    "--model-id",
                    model_id,
                    "--runtime",
                    "podman",
                    "--image",
                    "test-image:v4-test",
                ]
                check = subprocess.run(
                    [*base, "--check"],
                    env=env,
                    capture_output=True,
                    text=True,
                    check=False,
                )
                self.assertEqual(check.returncode, 0, f"stderr:\n{check.stderr}\nstdout:\n{check.stdout}")
                self.assertIn("Host preflight ok", check.stdout)
                self.assertIn("Container preflight ok", check.stdout)
                self.assertIn(("GET", "/v1/models", f"Bearer {secret}"), requests_seen)
                self.assertIn(("POST", "/v1/chat/completions", f"Bearer {secret}"), requests_seen)
                podman_calls = podman_log.read_text(encoding="utf-8")
                self.assertIn("--network=host", podman_calls)
                self.assertIn("-e MODEL_API_KEY", podman_calls)
                self.assertNotIn(secret, podman_calls)

                run = subprocess.run(
                    [*base, "--name", "local-test-run", "--only", "1", "--skip-roles"],
                    env=env,
                    capture_output=True,
                    text=True,
                    check=False,
                )
                self.assertEqual(run.returncode, 0, f"stderr:\n{run.stderr}\nstdout:\n{run.stdout}")
                args = args_log.read_text(encoding="utf-8").splitlines()
                self.assertIn("--strict", args)
                self.assertIn("--image", args)
                self.assertIn("test-image:v4-test", args)
                self.assertIn("--name", args)
                self.assertIn("local-test-run", args)
                self.assertIn("--only", args)
                self.assertIn("1", args)
                self.assertIn("--skip-roles", args)
                self.assertEqual(env_log.read_text(encoding="utf-8").strip(), secret)
                generated = json.loads(models_copy.read_text(encoding="utf-8"))
                self.assertEqual(generated["providers"]["local"]["apiKey"], "${MODEL_API_KEY}")
                self.assertNotIn(secret, models_copy.read_text(encoding="utf-8"))

                too_large = subprocess.run(
                    [*base, "--check"],
                    env={**env, "LOCAL_MODEL_CONTEXT_WINDOW": "524288"},
                    capture_output=True,
                    text=True,
                    check=False,
                )
                self.assertEqual(too_large.returncode, 2)
                self.assertIn("exceeds the server's max_model_len", too_large.stderr)
        finally:
            server.shutdown()
            server.server_close()


class SuiteRunnerTests(unittest.TestCase):
    def setUp(self) -> None:
        self.mod = load_module("run_vast_suite", RUN_SUITE)

    def test_validation_and_merging(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            # Duplicate names rejected
            dup = root / "dup.json"
            dup.write_text(json.dumps({
                "schemaVersion": 1,
                "runs": [
                    {"name": "m1", "hfRepo": "org/a", "hfFile": "a.basalt"},
                    {"name": "m1", "hfRepo": "org/b", "hfFile": "b.basalt"},
                ],
            }), encoding="utf-8")
            with self.assertRaises(self.mod.SuiteValidationError):
                self.mod.load_and_validate_suite(dup)

            # Missing source rejected
            missing = root / "missing.json"
            missing.write_text(json.dumps({
                "schemaVersion": 1,
                "runs": [{"name": "m1"}],
            }), encoding="utf-8")
            with self.assertRaises(self.mod.SuiteValidationError):
                self.mod.load_and_validate_suite(missing)

            # hfRepo without hfFile rejected for basalt
            no_file = root / "no-file.json"
            no_file.write_text(json.dumps({
                "schemaVersion": 1,
                "runs": [{"name": "m1", "hfRepo": "org/a"}],
            }), encoding="utf-8")
            with self.assertRaises(self.mod.SuiteValidationError):
                self.mod.load_and_validate_suite(no_file)

            # api-key forbidden in basaltServer/basaltEngine
            bad_key = root / "bad-key.json"
            bad_key.write_text(json.dumps({
                "schemaVersion": 1,
                "defaults": {"basaltServer": {"api-key": "nope"}},
                "runs": [{"name": "m1", "hfRepo": "org/a", "hfFile": "a.basalt"}],
            }), encoding="utf-8")
            with self.assertRaises(self.mod.SuiteValidationError):
                self.mod.load_and_validate_suite(bad_key)

            # Deep merge basaltEngine/basaltServer & omit samplingParams when unset
            valid = root / "valid.json"
            valid.write_text(json.dumps({
                "schemaVersion": 1,
                "defaults": {
                    "basaltEngine": {"kv": "int8", "max-context": 262144, "vision": "dynamic"},
                    "basaltServer": {"debug": False},
                    "serverArgs": ["--terse"],
                },
                "runs": [
                    {
                        "name": "m1",
                        "hfRepo": "jesdga/Qwen4-35B-A3B-Basalt",
                        "hfFile": "Qwen4-35B-A3B-NVFP4.basalt",
                        "basaltEngine": {"ple-io": "ram"},
                        "extraServerArgs": ["--request-lines"],
                    }
                ],
            }), encoding="utf-8")
            _, specs = self.mod.load_and_validate_suite(valid)
            self.assertEqual(specs[0]["basaltEngine"]["kv"], "int8")
            self.assertEqual(specs[0]["basaltEngine"]["vision"], "dynamic")
            self.assertEqual(specs[0]["basaltEngine"]["ple-io"], "ram")
            self.assertEqual(specs[0]["basaltServer"]["debug"], False)
            self.assertEqual(specs[0]["serverArgs"], ["--terse", "--request-lines"])
            models_json = self.mod.build_models_json(specs[0])
            model_entry = models_json["providers"]["basalt"]["models"][0]
            self.assertNotIn("samplingParams", model_entry)

            # minRamGb / minDiskGb validation
            bad_host_req = root / "bad-host-req.json"
            for bad_key, bad_val in (("minRamGb", 0), ("minRamGb", -4), ("minRamGb", True), ("minDiskGb", 0), ("minDiskGb", "150")):
                bad_host_req.write_text(json.dumps({
                    "schemaVersion": 1,
                    "runs": [{"name": "m1", "hfRepo": "org/a", "hfFile": "a.basalt", bad_key: bad_val}],
                }), encoding="utf-8")
                with self.assertRaises(self.mod.SuiteValidationError, msg=f"{bad_key}={bad_val!r}"):
                    self.mod.load_and_validate_suite(bad_host_req)

            # build_single_run_manifest slices to one run and strips host-only keys
            multi_raw = {
                "schemaVersion": 1,
                "defaults": {"backend": "basalt", "minRamGb": 32, "minDiskGb": 120},
                "runs": [
                    {"name": "m1", "hfRepo": "org/a", "hfFile": "a.basalt", "minRamGb": 64},
                    {"name": "m2", "hfRepo": "org/b", "hfFile": "b.basalt", "minDiskGb": 150},
                ],
            }
            sliced = self.mod.build_single_run_manifest(multi_raw, "m2")
            self.assertEqual(sliced["schemaVersion"], 1)
            self.assertNotIn("minRamGb", sliced["defaults"])
            self.assertNotIn("minDiskGb", sliced["defaults"])
            self.assertEqual(len(sliced["runs"]), 1)
            self.assertEqual(sliced["runs"][0]["name"], "m2")
            self.assertNotIn("minDiskGb", sliced["runs"][0])

    def test_example_manifest_includes_mistral_5_nano(self) -> None:
        example_path = REPO_ROOT / "vast-suite.example.json"
        raw = json.loads(example_path.read_text(encoding="utf-8"))
        _, specs = self.mod.load_and_validate_suite(example_path)
        by_name = {s["name"]: s for s in specs}

        self.assertIn("muse-glimmer-1.5-nvfp4", by_name)
        mg = by_name["muse-glimmer-1.5-nvfp4"]
        self.assertEqual(mg["costCampaign"], "muse-glimmer-1.5-m1")
        self.assertEqual(mg["gpu"], "RTX_PRO_4000")
        self.assertEqual(mg["minGpuRamGb"], 23.0)
        self.assertEqual(mg["minRamGb"], 32.0)
        self.assertEqual(mg["minDiskGb"], 80.0)

        self.assertIn("qwen4-35b-a3b-nvfp4", by_name)
        q4 = by_name["qwen4-35b-a3b-nvfp4"]
        self.assertEqual(q4["costCampaign"], "qwen4-35b-m1")
        self.assertEqual(q4["gpu"], "RTX_5080")
        self.assertEqual(q4["minGpuRamGb"], 15.5)
        self.assertEqual(q4["minRamGb"], 48.0)
        self.assertEqual(q4["minDiskGb"], 120.0)

        self.assertIn("mistral-5-nano-mxfp4", by_name)
        m5 = by_name["mistral-5-nano-mxfp4"]
        self.assertEqual(m5["costCampaign"], "mistral5-nano-m1")
        self.assertEqual(m5["modelId"], "Mistral-5-Nano-Preview-MXFP4")
        self.assertEqual(m5["hfRepo"], "jesdga/Mistral-5-Nano-Basalt")
        self.assertEqual(m5["hfFile"], "Mistral-5-Nano-Preview-MXFP4.basalt")
        self.assertEqual(m5["gpu"], "RTX_5080")
        self.assertEqual(m5["minGpuRamGb"], 15.5)
        self.assertEqual(m5["basaltEngine"]["kv"], "fp8")
        self.assertEqual(m5["basaltEngine"]["max-context"], 262144)
        self.assertEqual(m5["basaltEngine"]["vision"], "dynamic")
        self.assertEqual(m5["minRamGb"], 80.0)
        self.assertEqual(m5["minDiskGb"], 120.0)
        models_json = self.mod.build_models_json(m5)
        model_entry = models_json["providers"]["basalt"]["models"][0]
        self.assertEqual(model_entry["input"], ["text", "image"])
        self.assertNotIn("samplingParams", model_entry)

        for name in ("muse-glimmer-1.5-nvfp4", "qwen4-35b-a3b-nvfp4", "mistral-5-nano-mxfp4"):
            sliced = self.mod.build_single_run_manifest(raw, name)
            run_entry = sliced["runs"][0]
            self.assertNotIn("costCampaign", run_entry)
            self.assertNotIn("gpu", run_entry)
            self.assertNotIn("minGpuRamGb", run_entry)
            self.assertNotIn("minRamGb", run_entry)
            self.assertNotIn("minDiskGb", run_entry)

    def test_single_model_per_container_enforcement_and_run_selection(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            opt = make_fake_opt_dir(root)
            out_dir = root / "out"
            cache_dir = root / "cache"
            fake_bin = root / "bin"
            events_log = root / "events.log"
            p1 = free_port()

            write_executable(
                fake_bin / "hf",
                """\
                #!/usr/bin/env python3
                import os, sys
                from pathlib import Path
                args = sys.argv[1:]
                local_dir = Path(args[args.index("--local-dir") + 1])
                local_dir.mkdir(parents=True, exist_ok=True)
                (local_dir / args[2]).write_text("pack", encoding="utf-8")
                with Path(os.environ["TEST_EVENTS_LOG"]).open("a", encoding="utf-8") as fh:
                    fh.write(f"HF:{args[2]}\\n")
                """,
            )
            write_executable(
                fake_bin / "basalt",
                """\
                #!/usr/bin/env python3
                import http.server, json, os, signal, sys
                from pathlib import Path
                args = sys.argv[1:]
                if args == ["--version"]:
                    print("basalt v0.11.0 (test)")
                    sys.exit(0)
                if args == ["doctor"]:
                    with Path(os.environ["TEST_EVENTS_LOG"]).open("a", encoding="utf-8") as fh:
                        fh.write("DOCTOR\\n")
                    print("doctor: ok")
                    sys.exit(0)
                cfg = json.loads(Path(args[args.index("--config") + 1]).read_text(encoding="utf-8"))
                port = int(cfg["server"]["port"])
                class Handler(http.server.BaseHTTPRequestHandler):
                    def log_message(self, *args): pass
                    def do_GET(self):
                        self.send_response(200)
                        self.end_headers()
                        self.wfile.write(b'{"loaded": true}')
                signal.signal(signal.SIGTERM, lambda _s, _f: sys.exit(0))
                srv = http.server.HTTPServer(("127.0.0.1", port), Handler)
                while True:
                    srv.handle_request()
                """,
            )

            suite_file = root / "multi.json"
            suite_file.write_text(json.dumps({
                "schemaVersion": 1,
                "defaults": {"backend": "basalt", "fromMilestone": 1, "toMilestone": 1, "startupTimeoutSeconds": 10},
                "runs": [
                    {"name": "model-a", "hfRepo": "org/a", "hfFile": "a.basalt", "port": p1},
                    {"name": "model-b", "hfRepo": "org/b", "hfFile": "b.basalt", "port": p1},
                ],
            }), encoding="utf-8")
            env = dict(os.environ)
            env["TEST_EVENTS_LOG"] = str(events_log)
            env["PATH"] = f"{fake_bin}:{env['PATH']}"

            # Executing a multi-model manifest without --run fails fast (exit 2) before doctor/download
            proc_multi = subprocess.run(
                [sys.executable, str(RUN_SUITE), "--suite", str(suite_file), "--output-dir", str(out_dir), "--cache-dir", str(cache_dir), "--opt-dir", str(opt)],
                env=env, capture_output=True, text=True, check=False,
            )
            self.assertEqual(proc_multi.returncode, 2)
            self.assertIn("one model at a time", proc_multi.stderr)
            self.assertFalse(events_log.exists())

            # Unknown --run fails with exit 2
            proc_unknown = subprocess.run(
                [sys.executable, str(RUN_SUITE), "--suite", str(suite_file), "--run", "nope", "--output-dir", str(out_dir), "--cache-dir", str(cache_dir), "--opt-dir", str(opt)],
                env=env, capture_output=True, text=True, check=False,
            )
            self.assertEqual(proc_unknown.returncode, 2)
            self.assertIn("nope", proc_unknown.stderr)
            self.assertFalse(events_log.exists())

            # --run model-b executes strictly model-b
            proc_one = subprocess.run(
                [sys.executable, str(RUN_SUITE), "--suite", str(suite_file), "--run", "model-b", "--output-dir", str(out_dir), "--cache-dir", str(cache_dir), "--opt-dir", str(opt), "--health-poll-interval", "0.05"],
                env=env, capture_output=True, text=True, check=False,
            )
            self.assertEqual(proc_one.returncode, 0, proc_one.stderr)
            events = events_log.read_text(encoding="utf-8").splitlines()
            self.assertEqual(events, ["DOCTOR", "HF:b.basalt"])
            status = json.loads((out_dir / "suite-status.json").read_text(encoding="utf-8"))
            self.assertEqual(status["state"], "completed")
            self.assertEqual([r["name"] for r in status["runs"]], ["model-b"])

    def test_basalt_lifecycle_doctor_hf_download_health_cleanup_and_resume(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            opt = make_fake_opt_dir(root)
            out_ok = root / "out-ok"
            out_crash = root / "out-crash"
            out_keep = root / "out-keep"
            cache_dir = root / "cache"
            fake_bin = root / "bin"
            events_log = root / "basalt-events.log"
            p1, p2, p3 = free_port(), free_port(), free_port()

            write_executable(
                fake_bin / "hf",
                """\
                #!/usr/bin/env python3
                import os, sys
                from pathlib import Path
                args = sys.argv[1:]
                events = Path(os.environ["TEST_EVENTS_LOG"])
                assert args[0] == "download", args
                repo, filename = args[1], args[2]
                local_dir = Path(args[args.index("--local-dir") + 1])
                local_dir.mkdir(parents=True, exist_ok=True)
                token_seen = "yes" if os.environ.get("HF_TOKEN") == "hf_test_secret_token" else "no"
                with events.open("a", encoding="utf-8") as fh:
                    fh.write(f"HF_DOWNLOAD:{repo}:{filename}:token={token_seen}\\n")
                (local_dir / filename).write_text("basalt-pack-bytes", encoding="utf-8")
                sys.exit(0)
                """,
            )

            write_executable(
                fake_bin / "basalt",
                """\
                #!/usr/bin/env python3
                import http.server, json, os, signal, sys
                from pathlib import Path
                events = Path(os.environ["TEST_EVENTS_LOG"])
                args = sys.argv[1:]
                if args == ["--version"]:
                    print("basalt v0.11.0 (test)")
                    sys.exit(0)
                if args == ["doctor"]:
                    with events.open("a", encoding="utf-8") as fh:
                        fh.write("DOCTOR\\n")
                    if os.environ.get("TEST_DOCTOR_FAIL") == "1":
                        print("doctor: missing cuBLAS 13", file=sys.stderr)
                        sys.exit(1)
                    print("doctor: ok")
                    sys.exit(0)
                assert args[0] == "serve", args
                cfg_path = Path(args[args.index("--config") + 1])
                assert "--health-loading" in args and args[args.index("--health-loading") + 1] == "503", args
                cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
                assert cfg["version"] == 2, cfg
                assert cfg["engine"]["kv"] == "int8", cfg
                assert cfg["engine"]["vision"] == "dynamic", cfg
                assert cfg["engine"]["max-context"] == 262144, cfg
                model_entry = cfg["models"][0]
                alias = model_entry["alias"]
                port = int(cfg["server"]["port"])
                model_file = Path(model_entry["model"])
                assert model_file.is_file() and model_file.stat().st_size > 0, f"missing {model_file}"
                with events.open("a", encoding="utf-8") as fh:
                    fh.write(f"START:{alias}:port={port}\\n")

                if "crash" in alias:
                    print("boom: basalt simulated crash", file=sys.stderr, flush=True)
                    sys.exit(42)

                hits = {"n": 0}
                class Handler(http.server.BaseHTTPRequestHandler):
                    def log_message(self, *args): pass
                    def do_GET(self):
                        if self.path == "/health":
                            hits["n"] += 1
                            if hits["n"] == 1:
                                self.send_response(503)
                                self.end_headers()
                                self.wfile.write(b'{"loaded": false, "progress": 0.4}')
                            elif hits["n"] == 2:
                                self.send_response(200)
                                self.end_headers()
                                self.wfile.write(b'{"loaded": false}')
                            else:
                                self.send_response(200)
                                self.end_headers()
                                self.wfile.write(b'{"loaded": true}')
                        else:
                            self.send_response(404)
                            self.end_headers()

                def stop_handler(_s, _f):
                    with events.open("a", encoding="utf-8") as fh:
                        fh.write(f"STOP:{alias}\\n")
                    sys.exit(0)
                signal.signal(signal.SIGTERM, stop_handler)
                srv = http.server.HTTPServer(("127.0.0.1", port), Handler)
                while True:
                    srv.handle_request()
                """,
            )

            env = dict(os.environ)
            env["TEST_EVENTS_LOG"] = str(events_log)
            env["HF_TOKEN"] = "hf_test_secret_token"
            env["PATH"] = f"{fake_bin}:{env['PATH']}"

            def write_single_suite(fname: str, run_entry: dict[str, Any]) -> Path:
                p = root / fname
                p.write_text(json.dumps({
                    "schemaVersion": 1,
                    "defaults": {
                        "backend": "basalt",
                        "fromMilestone": 1,
                        "toMilestone": 1,
                        "thinking": "low",
                        "startupTimeoutSeconds": 15,
                        "basaltEngine": {
                            "kv": "int8",
                            "max-context": 262144,
                            "vision": "dynamic",
                        },
                    },
                    "runs": [run_entry],
                }), encoding="utf-8")
                return p

            s_ok = write_single_suite("ok.json", {
                "name": "muse-ok-clean",
                "modelId": "Muse-Glimmer-1.5-30B-NVFP4",
                "hfRepo": "jesdga/Muse-Glimmer-1.5-Basalt",
                "hfFile": "Muse-Glimmer-1.5-30B-NVFP4.basalt",
                "port": p1,
                "cleanupModelCache": True,
            })
            s_crash = write_single_suite("crash.json", {
                "name": "qwen-crash",
                "modelId": "qwen-crash",
                "hfRepo": "jesdga/Qwen4-35B-A3B-Basalt",
                "hfFile": "Qwen4-35B-A3B-NVFP4.basalt",
                "port": p2,
                "cleanupModelCache": True,
            })
            s_keep = write_single_suite("keep.json", {
                "name": "qwen-ok-keep",
                "modelId": "Qwen4-35B-A3B-NVFP4",
                "hfRepo": "jesdga/Qwen4-35B-A3B-Basalt",
                "hfFile": "Qwen4-35B-A3B-NVFP4.basalt",
                "port": p3,
                "cleanupModelCache": False,
            })

            def invoke(suite_path: Path, out_dir: Path, extra: list[str] | None = None) -> subprocess.CompletedProcess[str]:
                cmd = [
                    sys.executable, str(RUN_SUITE),
                    "--suite", str(suite_path),
                    "--output-dir", str(out_dir),
                    "--cache-dir", str(cache_dir),
                    "--opt-dir", str(opt),
                    "--health-poll-interval", "0.05",
                    *(extra or []),
                ]
                return subprocess.run(cmd, env=env, capture_output=True, text=True, check=False)

            proc_ok = invoke(s_ok, out_ok)
            self.assertEqual(proc_ok.returncode, 0, f"stderr:\n{proc_ok.stderr}\nstdout:\n{proc_ok.stdout}")
            status_ok = json.loads((out_ok / "suite-status.json").read_text(encoding="utf-8"))
            self.assertEqual(status_ok["state"], "completed")
            self.assertTrue(status_ok["doctor"]["ok"])
            self.assertEqual(status_ok["runs"][0]["state"], "completed")
            self.assertFalse((cache_dir / "muse-ok-clean").exists())

            proc_crash = invoke(s_crash, out_crash)
            self.assertEqual(proc_crash.returncode, 1)
            status_crash = json.loads((out_crash / "suite-status.json").read_text(encoding="utf-8"))
            self.assertEqual(status_crash["state"], "failed")
            self.assertEqual(status_crash["runs"][0]["state"], "failed")
            self.assertIn("boom: basalt simulated crash", status_crash["runs"][0]["error"])
            self.assertFalse((cache_dir / "qwen-crash").exists())

            proc_keep = invoke(s_keep, out_keep)
            self.assertEqual(proc_keep.returncode, 0, f"stderr:\n{proc_keep.stderr}\nstdout:\n{proc_keep.stdout}")
            status_keep = json.loads((out_keep / "suite-status.json").read_text(encoding="utf-8"))
            self.assertEqual(status_keep["state"], "completed")
            self.assertTrue((cache_dir / "shared" / "Qwen4-35B-A3B-NVFP4.basalt").is_file())

            events = events_log.read_text(encoding="utf-8").splitlines()
            self.assertEqual(events.count("DOCTOR"), 3)
            self.assertIn("HF_DOWNLOAD:jesdga/Muse-Glimmer-1.5-Basalt:Muse-Glimmer-1.5-30B-NVFP4.basalt:token=yes", events)
            self.assertIn("STOP:Muse-Glimmer-1.5-30B-NVFP4", events)
            self.assertIn("STOP:Qwen4-35B-A3B-NVFP4", events)

            # meta.json enriched with localInference + basaltVersion + basaltConfig
            meta1 = json.loads((out_ok / "runs" / "muse-ok-clean-v4-abcdef1" / "meta.json").read_text(encoding="utf-8"))
            self.assertEqual(meta1["localInference"]["backend"], "basalt")
            self.assertEqual(meta1["localInference"]["basaltVersion"], "basalt v0.11.0 (test)")
            self.assertEqual(meta1["localInference"]["hfRepo"], "jesdga/Muse-Glimmer-1.5-Basalt")
            self.assertEqual(meta1["localInference"]["hfFile"], "Muse-Glimmer-1.5-30B-NVFP4.basalt")
            self.assertEqual(meta1["localInference"]["basaltConfig"]["engine"]["kv"], "int8")
            self.assertEqual(meta1["localInference"]["basaltConfig"]["engine"]["vision"], "dynamic")

            # Verify apiKey=local propagated to milestone runner
            m_txt = (out_ok / "runs" / "muse-ok-clean-v4-abcdef1" / "app" / "milestones.txt").read_text(encoding="utf-8")
            self.assertIn("apiKey=local", m_txt)

            # --resume skips already completed run
            s_resume = write_single_suite("resume.json", {
                "name": "muse-ok-clean",
                "modelId": "crash-if-run",
                "hfRepo": "jesdga/Muse-Glimmer-1.5-Basalt",
                "hfFile": "Muse-Glimmer-1.5-30B-NVFP4.basalt",
                "port": p1,
            })
            proc2 = invoke(s_resume, out_ok, extra=["--resume"])
            self.assertEqual(proc2.returncode, 0, proc2.stderr)
            resumed = json.loads((out_ok / "suite-status.json").read_text(encoding="utf-8"))
            self.assertEqual(resumed["state"], "completed")
            self.assertEqual(resumed["runs"][0]["state"], "skipped")

    def test_basalt_doctor_fails_fast_before_download(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            opt = make_fake_opt_dir(root)
            out_dir = root / "out"
            cache_dir = root / "cache"
            fake_bin = root / "bin"
            events_log = root / "doctor-fail-events.log"

            write_executable(
                fake_bin / "hf",
                """\
                #!/usr/bin/env python3
                import os, sys
                from pathlib import Path
                with Path(os.environ["TEST_EVENTS_LOG"]).open("a", encoding="utf-8") as fh:
                    fh.write("HF_DOWNLOAD_SHOULD_NOT_RUN\\n")
                sys.exit(0)
                """,
            )
            write_executable(
                fake_bin / "basalt",
                """\
                #!/usr/bin/env python3
                import sys
                if sys.argv[1:] == ["--version"]:
                    print("basalt v0.11.0")
                    sys.exit(0)
                if sys.argv[1:] == ["doctor"]:
                    print("doctor: missing cuBLAS 13", file=sys.stderr)
                    sys.exit(1)
                sys.exit(2)
                """,
            )
            suite_file = root / "suite.json"
            suite_file.write_text(json.dumps({
                "schemaVersion": 1,
                "runs": [
                    {
                        "name": "muse-doc-fail",
                        "hfRepo": "jesdga/Muse-Glimmer-1.5-Basalt",
                        "hfFile": "Muse-Glimmer-1.5-30B-NVFP4.basalt",
                    }
                ],
            }), encoding="utf-8")
            env = dict(os.environ)
            env["TEST_EVENTS_LOG"] = str(events_log)
            env["PATH"] = f"{fake_bin}:{env['PATH']}"

            proc = subprocess.run(
                [
                    sys.executable, str(RUN_SUITE),
                    "--suite", str(suite_file),
                    "--output-dir", str(out_dir),
                    "--cache-dir", str(cache_dir),
                    "--opt-dir", str(opt),
                ],
                env=env,
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(proc.returncode, 1)
            status = json.loads((out_dir / "suite-status.json").read_text(encoding="utf-8"))
            self.assertEqual(status["state"], "failed")
            self.assertFalse(status["doctor"]["ok"])
            self.assertIn("missing cuBLAS 13", status["error"])
            self.assertFalse(events_log.exists())


class VastOrchestratorTests(unittest.TestCase):
    def setUp(self) -> None:
        self.state = MockVastState()
        handler_cls = type("BoundMockVastHandler", (MockVastHandler,), {"state": self.state})
        self.server = ReusableTCPServer(("127.0.0.1", 0), handler_cls)
        self.port = self.server.server_address[1]
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.api_base = f"http://127.0.0.1:{self.port}"

    def tearDown(self) -> None:
        self.server.shutdown()
        self.server.server_close()

    def _make_fake_home(self, root: Path) -> Path:
        home = root / "home"
        (home / ".ssh").mkdir(parents=True, exist_ok=True)
        (home / "VAST").write_text("test-vast-secret-key\n", encoding="utf-8")
        (home / "HF_VAST").write_text("hf_test_secret_token\n", encoding="utf-8")
        (home / ".ssh" / "id_ed25519").write_text("fake-private-key\n", encoding="utf-8")
        return home

    def _make_shims(self, root: Path, scenario: str = "success", fail_names: set[str] | None = None) -> tuple[Path, Path]:
        bin_dir = root / "bin"
        remote_root = root / "remote"
        remote_root.mkdir(parents=True, exist_ok=True)
        fail_names_list = sorted(fail_names or set())

        write_executable(
            bin_dir / "ssh",
            f"""\
            #!/usr/bin/env python3
            import json, os, sys
            from pathlib import Path

            remote_base = Path({str(remote_root)!r})
            scenario = {scenario!r}
            fail_names = set({fail_names_list!r})
            args = sys.argv[1:]
            port = "default"
            if "-p" in args:
                port = args[args.index("-p") + 1]
            remote = remote_base / f"p{{port}}"
            cmd = args[-1]

            if "xspace-ssh-ok" in cmd:
                print("xspace-ssh-ok")
                sys.exit(0)
            if "mkdir -p" in cmd:
                (remote / "output" / "runs").mkdir(parents=True, exist_ok=True)
                (remote / "output" / "logs").mkdir(parents=True, exist_ok=True)
                sys.exit(0)
            if "/var/lib/xspace/suite.json" in cmd and "cat >" in cmd:
                remote.mkdir(parents=True, exist_ok=True)
                (remote / "suite.json").write_text(sys.stdin.read(), encoding="utf-8")
                sys.exit(0)
            if "/run/xspace-suite.env" in cmd and "cat >" in cmd:
                remote.mkdir(parents=True, exist_ok=True)
                env_path = remote / "xspace-suite.env"
                env_path.write_text(sys.stdin.read(), encoding="utf-8")
                os.chmod(env_path, 0o600)
                sys.exit(0)
            if "nohup" in cmd:
                (remote / "output" / "suite.pid").write_text("99999\\n", encoding="utf-8")
                (remote / "launched.txt").write_text(cmd, encoding="utf-8")
                print("99999")
                sys.exit(0)
            if "__XSPACE_ALIVE__" in cmd:
                poll_path = remote / "poll-count.txt"
                n = (int(poll_path.read_text(encoding="utf-8").strip()) if poll_path.is_file() else 0) + 1
                poll_path.write_text(str(n), encoding="utf-8")
                manifest = json.loads((remote / "suite.json").read_text(encoding="utf-8"))
                run_name = manifest["runs"][0]["name"]
                run_dir_name = f"{{run_name}}-v4-abcdef1"
                r_dir = remote / "output" / "runs" / run_dir_name
                should_fail = (scenario == "suite_fail") or (run_name in fail_names)
                if n == 1:
                    status = {{
                        "state": "running",
                        "runs": [{{"name": run_name, "runDirName": run_dir_name, "state": "running"}}],
                    }}
                    alive = 1
                else:
                    r_dir.mkdir(parents=True, exist_ok=True)
                    (r_dir / "meta.json").write_text(json.dumps({{"completedAt": "now", "model": run_name}}), encoding="utf-8")
                    final_state = "failed" if should_fail else "completed"
                    status = {{
                        "state": final_state,
                        "runs": [{{
                            "name": run_name,
                            "runDirName": run_dir_name,
                            "state": final_state,
                            "error": f"simulated failure for {{run_name}}" if should_fail else None,
                        }}],
                    }}
                    alive = 0
                (remote / "output" / "suite-status.json").write_text(json.dumps(status), encoding="utf-8")
                print(f"__XSPACE_ALIVE__={{alive}}")
                print(json.dumps(status))
                sys.exit(0)
            if "cat /var/lib/xspace/output/suite-status.json" in cmd:
                p = remote / "output" / "suite-status.json"
                if p.is_file():
                    print(p.read_text(encoding="utf-8"))
                sys.exit(0)
            if "suite.log" in cmd:
                print("mock suite log")
                sys.exit(0)
            sys.exit(0)
            """,
        )

        write_executable(
            bin_dir / "rsync",
            f"""\
            #!/usr/bin/env python3
            import shlex, shutil, sys
            from pathlib import Path

            remote_base = Path({str(remote_root)!r})
            port = "default"
            if "-e" in sys.argv:
                ssh_cmd = shlex.split(sys.argv[sys.argv.index("-e") + 1])
                if "-p" in ssh_cmd:
                    port = ssh_cmd[ssh_cmd.index("-p") + 1]
            remote = remote_base / f"p{{port}}"
            src = sys.argv[-2].split(":", 1)[1].lstrip("/")
            dst = Path(sys.argv[-1])
            rel = src.removeprefix("var/lib/xspace/")
            src_path = remote / rel
            dst.mkdir(parents=True, exist_ok=True)
            if src_path.is_dir():
                shutil.copytree(src_path, dst, dirs_exist_ok=True)
            remote.mkdir(parents=True, exist_ok=True)
            with (remote / "rsync-calls.log").open("a", encoding="utf-8") as fh:
                fh.write(f"{{src}} -> {{dst}}\\n")
            sys.exit(0)
            """,
        )
        return bin_dir, remote_root

    def _base_env(self, bin_dir: Path, home: Path) -> dict[str, str]:
        env = dict(os.environ)
        env["PATH"] = f"{bin_dir}:{env['PATH']}"
        env["HOME"] = str(home)
        env.pop("VAST_API_KEY", None)
        env.pop("HF_TOKEN", None)
        env["DEEPSEEK_API_KEY"] = "ds_should_never_be_forwarded"
        return env

    def test_rtx5090_driver_cuda_ram_filtering_and_dry_run(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            home = self._make_fake_home(root)
            env = self._base_env(root / "bin", home)

            # Default search restricts to RTX 5090, CUDA >= 13.0, driver >= 580.95.05,
            # excludes buggy 615.70.00, excludes RTX 5090D / 4090 / A100, excludes RAM < 32GB.
            proc = subprocess.run(
                [sys.executable, str(VAST_RUN), "--api-base", self.api_base, "search"],
                env=env,
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(proc.returncode, 0, proc.stderr)
            self.assertIn("102", proc.stdout)  # RTX_5090 580.95.05
            self.assertIn("105", proc.stdout)  # RTX 5090 615.71.09
            for bad_id in ("101", "103", "104", "106", "107", "108", "109", "110"):
                self.assertNotIn(f" {bad_id} ", f" {proc.stdout} ")

            bundle_reqs = [body for method, path, body in self.state.requests if method == "POST" and path.rstrip("/") == "/bundles"]
            self.assertTrue(bundle_reqs)
            self.assertEqual(bundle_reqs[0].get("gpu_name"), {"in": ["RTX 5090", "RTX_5090"]})
            self.assertEqual(bundle_reqs[0].get("order"), [["dph_total", "asc"]])

            # Disabling country exclusion includes offer 110 (China, CN)
            proc_with_cn = subprocess.run(
                [sys.executable, str(VAST_RUN), "--api-base", self.api_base, "search", "--exclude-country", ""],
                env=env,
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(proc_with_cn.returncode, 0, proc_with_cn.stderr)
            self.assertIn("110", proc_with_cn.stdout)

            # Non-5090 --gpu is rejected
            proc_bad_gpu = subprocess.run(
                [sys.executable, str(VAST_RUN), "--api-base", self.api_base, "search", "--gpu", "RTX_4090"],
                env=env,
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertNotEqual(proc_bad_gpu.returncode, 0)
            self.assertIn("RTX 5090", proc_bad_gpu.stderr)

            # Dry run picks cheapest valid RTX 5090 (102), defaults sshKey & HF_VAST, omits DEEPSEEK_API_KEY
            suite = root / "suite.json"
            suite.write_text(json.dumps({
                "schemaVersion": 1,
                "runs": [
                    {
                        "name": "muse-nvfp4",
                        "hfRepo": "jesdga/Muse-Glimmer-1.5-Basalt",
                        "hfFile": "Muse-Glimmer-1.5-30B-NVFP4.basalt",
                    }
                ],
            }), encoding="utf-8")
            proc2 = subprocess.run(
                [
                    sys.executable, str(VAST_RUN),
                    "--api-base", self.api_base,
                    "run",
                    "--suite", str(suite),
                    "--dry-run",
                ],
                env=env,
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(proc2.returncode, 0, proc2.stderr)
            data = json.loads(proc2.stdout)
            self.assertEqual(data["selectedOffer"]["id"], 102)
            self.assertEqual(data["sshKey"], str(home / ".ssh" / "id_ed25519"))
            self.assertEqual(data["hfTokenSource"], str(home / "HF_VAST"))
            self.assertEqual(data["remoteEnvKeys"], ["BENCH_IMAGE", "HF_TOKEN"])
            self.assertNotIn("hf_test_secret_token", proc2.stdout)
            self.assertNotIn("test-vast-secret-key", proc2.stdout)
            self.assertEqual(len(self.state.create_payloads), 0)
            self.assertEqual(len(self.state.deleted_ids), 0)

    def test_full_run_incremental_sync_no_secrets_in_api_and_destroy(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            home = self._make_fake_home(root)
            bin_dir, remote_root = self._make_shims(root, scenario="success")
            out_dir = root / "runs"
            suite = root / "suite.json"
            suite.write_text(json.dumps({
                "schemaVersion": 1,
                "runs": [
                    {
                        "name": "muse-nvfp4",
                        "hfRepo": "jesdga/Muse-Glimmer-1.5-Basalt",
                        "hfFile": "Muse-Glimmer-1.5-30B-NVFP4.basalt",
                    },
                    {
                        "name": "qwen-nvfp4",
                        "hfRepo": "jesdga/Qwen4-35B-A3B-Basalt",
                        "hfFile": "Qwen4-35B-A3B-NVFP4.basalt",
                    },
                ],
            }), encoding="utf-8")
            env = self._base_env(bin_dir, home)

            proc = subprocess.run(
                [
                    sys.executable, str(VAST_RUN),
                    "--api-base", self.api_base,
                    "run",
                    "--suite", str(suite),
                    "--output-dir", str(out_dir),
                    "--poll-interval", "0",
                ],
                env=env,
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(proc.returncode, 0, f"stderr:\n{proc.stderr}\nstdout:\n{proc.stdout}")
            self.assertIn("Billing stopped", proc.stdout)

            # Zero secrets leaked in Vast API PUT payloads; one dedicated instance per model
            self.assertEqual(len(self.state.create_payloads), 2)
            for payload in self.state.create_payloads:
                payload_str = json.dumps(payload)
                self.assertEqual(payload["runtype"], "ssh")
                self.assertNotIn("hf_test_secret_token", payload_str)
                self.assertNotIn("ds_should_never_be_forwarded", payload_str)
                self.assertNotIn("test-vast-secret-key", payload_str)

            # Each instance received a strictly single-model suite.json, 0600 env file, and sourced xspace-env.sh
            for inst_port in ("27000", "27001"):
                inst_dir = remote_root / f"p{inst_port}"
                uploaded = json.loads((inst_dir / "suite.json").read_text(encoding="utf-8"))
                self.assertEqual(len(uploaded["runs"]), 1)
                env_file = inst_dir / "xspace-suite.env"
                self.assertEqual(stat.S_IMODE(env_file.stat().st_mode), 0o600)
                env_text = env_file.read_text(encoding="utf-8")
                self.assertIn("BENCH_IMAGE=", env_text)
                self.assertIn("HF_TOKEN=", env_text)
                self.assertNotIn("VAST_API_KEY", env_text)
                self.assertNotIn("DEEPSEEK_API_KEY", env_text)
                launched_cmd = (inst_dir / "launched.txt").read_text(encoding="utf-8")
                self.assertIn("/etc/profile.d/xspace-env.sh", launched_cmd)

            # Both runs synced and both instances destroyed + verified absent
            self.assertTrue((out_dir / "muse-nvfp4-v4-abcdef1" / "meta.json").is_file())
            self.assertTrue((out_dir / "qwen-nvfp4-v4-abcdef1" / "meta.json").is_file())
            self.assertEqual(sorted(self.state.deleted_ids), [5000, 5001])
            self.assertEqual(self.state.instances, {})
            self.assertTrue(any(m == "GET" and p.startswith("/api/v1/instances") for m, p, _ in self.state.requests))

            all_rsync = "\n".join(
                (remote_root / f"p{p}" / "rsync-calls.log").read_text(encoding="utf-8")
                for p in ("27000", "27001")
            )
            self.assertIn("muse-nvfp4-v4-abcdef1", all_rsync)
            self.assertIn("qwen-nvfp4-v4-abcdef1", all_rsync)

    def test_parallel_isolation_and_per_model_host_requirements(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            home = self._make_fake_home(root)
            bin_dir, remote_root = self._make_shims(root, scenario="success", fail_names={"qwen-nvfp4"})
            out_dir = root / "runs"
            suite = root / "suite.json"
            suite.write_text(json.dumps({
                "schemaVersion": 1,
                "runs": [
                    {
                        "name": "muse-nvfp4",
                        "hfRepo": "jesdga/Muse-Glimmer-1.5-Basalt",
                        "hfFile": "Muse-Glimmer-1.5-30B-NVFP4.basalt",
                    },
                    {
                        "name": "qwen-nvfp4",
                        "hfRepo": "jesdga/Qwen4-35B-A3B-Basalt",
                        "hfFile": "Qwen4-35B-A3B-NVFP4.basalt",
                    },
                ],
            }), encoding="utf-8")
            env = self._base_env(bin_dir, home)

            # --parallel launches 2 models on distinct offers/machines; failure of qwen does not ruin muse
            proc = subprocess.run(
                [
                    sys.executable, str(VAST_RUN),
                    "--api-base", self.api_base,
                    "run",
                    "--suite", str(suite),
                    "--output-dir", str(out_dir),
                    "--parallel",
                    "--poll-interval", "0",
                ],
                env=env,
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(proc.returncode, 1, f"stderr:\n{proc.stderr}\nstdout:\n{proc.stdout}")
            put_offers = [int(p.strip("/").split("/")[1]) for m, p, _ in self.state.requests if m == "PUT" and p.startswith("/asks/")]
            self.assertEqual(sorted(put_offers), [102, 105])
            self.assertEqual(len(set(put_offers)), 2)
            self.assertEqual(sorted(self.state.deleted_ids), [5000, 5001])
            self.assertEqual(self.state.instances, {})
            for inst_port in ("27000", "27001"):
                uploaded = json.loads((remote_root / f"p{inst_port}" / "suite.json").read_text(encoding="utf-8"))
                self.assertEqual(len(uploaded["runs"]), 1)
            self.assertTrue((out_dir / "muse-nvfp4-v4-abcdef1" / "meta.json").is_file())
            self.assertTrue((out_dir / "qwen-nvfp4-v4-abcdef1" / "meta.json").is_file())

            # --offer-id rejected when >1 model is selected
            proc_bad_offer = subprocess.run(
                [
                    sys.executable, str(VAST_RUN),
                    "--api-base", self.api_base,
                    "run",
                    "--suite", str(suite),
                    "--offer-id", "102",
                    "--dry-run",
                ],
                env=env,
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(proc_bad_offer.returncode, 2)
            self.assertIn("--offer-id", proc_bad_offer.stderr)

            # Per-model minRamGb / minDiskGb filtering in dry-run + --run selection
            req_suite = root / "req-suite.json"
            req_suite.write_text(json.dumps({
                "schemaVersion": 1,
                "runs": [
                    {
                        "name": "muse-64g",
                        "hfRepo": "jesdga/Muse-Glimmer-1.5-Basalt",
                        "hfFile": "Muse-Glimmer-1.5-30B-NVFP4.basalt",
                        "minRamGb": 64,
                    },
                    {
                        "name": "mistral-5-nano-96g",
                        "hfRepo": "jesdga/Mistral-5-Nano-Basalt",
                        "hfFile": "Mistral-5-Nano-Preview-MXFP4.basalt",
                        "minRamGb": 96,
                        "minDiskGb": 220,
                    },
                ],
            }), encoding="utf-8")
            proc_req = subprocess.run(
                [
                    sys.executable, str(VAST_RUN),
                    "--api-base", self.api_base,
                    "run",
                    "--suite", str(req_suite),
                    "--parallel",
                    "--dry-run",
                ],
                env=env,
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(proc_req.returncode, 0, proc_req.stderr)
            plan = json.loads(proc_req.stdout)
            self.assertTrue(plan["singleModelPerContainer"])
            self.assertEqual(plan["concurrency"], 2)
            by_name = {i["name"]: i for i in plan["instances"]}
            self.assertEqual(by_name["mistral-5-nano-96g"]["selectedOffer"]["id"], 111)
            self.assertEqual(by_name["mistral-5-nano-96g"]["diskGb"], 220.0)
            self.assertEqual(by_name["muse-64g"]["selectedOffer"]["id"], 102)

            # --run filters to a single model and allows --offer-id
            proc_run_filter = subprocess.run(
                [
                    sys.executable, str(VAST_RUN),
                    "--api-base", self.api_base,
                    "run",
                    "--suite", str(req_suite),
                    "--run", "mistral-5-nano-96g",
                    "--offer-id", "111",
                    "--dry-run",
                ],
                env=env,
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(proc_run_filter.returncode, 0, proc_run_filter.stderr)
            filtered = json.loads(proc_run_filter.stdout)
            self.assertEqual(filtered["suiteRuns"], ["mistral-5-nano-96g"])
            self.assertEqual(filtered["selectedOffer"]["id"], 111)

    def test_billing_safety_on_boot_fail_and_suite_fail(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            home = self._make_fake_home(root)
            bin_dir, _ = self._make_shims(root, scenario="suite_fail")
            suite = root / "suite.json"
            suite.write_text(json.dumps({
                "schemaVersion": 1,
                "runs": [
                    {
                        "name": "muse-nvfp4",
                        "hfRepo": "jesdga/Muse-Glimmer-1.5-Basalt",
                        "hfFile": "Muse-Glimmer-1.5-30B-NVFP4.basalt",
                    }
                ],
            }), encoding="utf-8")
            env = self._base_env(bin_dir, home)

            # Boot failure still destroys instance
            self.state.fail_boot_for_offer.add(102)
            proc_boot = subprocess.run(
                [
                    sys.executable, str(VAST_RUN),
                    "--api-base", self.api_base,
                    "run",
                    "--suite", str(suite),
                    "--offer-id", "102",
                    "--output-dir", str(root / "runs1"),
                ],
                env=env,
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(proc_boot.returncode, 1)
            self.assertIn(5000, self.state.deleted_ids)
            self.assertEqual(self.state.instances, {})

            # Suite failure still destroys instance by default
            self.state.fail_boot_for_offer.clear()
            proc_fail = subprocess.run(
                [
                    sys.executable, str(VAST_RUN),
                    "--api-base", self.api_base,
                    "run",
                    "--suite", str(suite),
                    "--offer-id", "102",
                    "--output-dir", str(root / "runs2"),
                    "--poll-interval", "0",
                ],
                env=env,
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(proc_fail.returncode, 1)
            self.assertIn(5001, self.state.deleted_ids)
            self.assertEqual(self.state.instances, {})

            # --keep-on-error preserves instance on failure
            proc_keep = subprocess.run(
                [
                    sys.executable, str(VAST_RUN),
                    "--api-base", self.api_base,
                    "run",
                    "--suite", str(suite),
                    "--offer-id", "102",
                    "--output-dir", str(root / "runs3"),
                    "--poll-interval", "0",
                    "--keep-on-error",
                ],
                env=env,
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(proc_keep.returncode, 1)
            self.assertNotIn(5002, self.state.deleted_ids)
            self.assertIn(5002, self.state.instances)

            # destroy subcommand cleans it up
            proc_destroy = subprocess.run(
                [
                    sys.executable, str(VAST_RUN),
                    "--api-base", self.api_base,
                    "destroy",
                    "--instance", "5002",
                ],
                env=env,
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(proc_destroy.returncode, 0, proc_destroy.stderr)
            self.assertEqual(self.state.instances, {})

    def test_vast_client_retries_429_and_caches_instances(self) -> None:
        vast_mod = load_module("vast_run_429", VAST_RUN)
        client = vast_mod.VastClient("test-key", self.api_base)
        self.state.instances[7001] = {
            "id": 7001,
            "actual_status": "running",
            "ssh_host": "mock.vast.test",
            "ssh_port": 22001,
        }
        # Two consecutive 429s followed by success should retry transparently.
        self.state.rate_limit_get_remaining = 2
        self.state.rate_limit_retry_after = 0.05
        inst = client.get_instance(7001)
        self.assertIsNotNone(inst)
        self.assertEqual(inst["id"], 7001)
        get_reqs = [r for r in self.state.requests if r[0] == "GET" and r[1].startswith("/api/v1/instances")]
        self.assertEqual(len(get_reqs), 3)

        # Cached reads within max_age should reuse the previous snapshot.
        inst2 = client.get_instance(7001, max_age=5.0)
        self.assertIsNotNone(inst2)
        get_reqs_after_cache = [r for r in self.state.requests if r[0] == "GET" and r[1].startswith("/api/v1/instances")]
        self.assertEqual(len(get_reqs_after_cache), 3)

        # If a requested ID is missing from the cache, refetch fresh before returning None.
        self.state.instances[7002] = {
            "id": 7002,
            "actual_status": "running",
            "ssh_host": "mock.vast.test",
            "ssh_port": 22002,
        }
        inst3 = client.get_instance(7002, max_age=5.0)
        self.assertIsNotNone(inst3)
        self.assertEqual(inst3["id"], 7002)
        get_reqs_after_miss = [r for r in self.state.requests if r[0] == "GET" and r[1].startswith("/api/v1/instances")]
        self.assertEqual(len(get_reqs_after_miss), 4)

    def test_wait_for_instance_ssh_survives_transient_429(self) -> None:
        vast_mod = load_module("vast_run_wait_429", VAST_RUN)
        client = vast_mod.VastClient("test-key", self.api_base)
        self.state.instances[7010] = {
            "id": 7010,
            "actual_status": "running",
            "ssh_host": "mock.vast.test",
            "ssh_port": 22010,
        }
        # Simulate more 429s than a single request retry budget inside wait_for_instance_ssh
        original_get = client.get_instance
        calls = {"n": 0}

        def flaky_get(instance_id: int, **kwargs: Any) -> dict[str, Any] | None:
            calls["n"] += 1
            if calls["n"] == 1:
                raise vast_mod.VastAPIError(429, '{"error":"HTTPTooManyRequests","retry_after":0.05}')
            return original_get(instance_id, **kwargs)

        client.get_instance = flaky_get  # type: ignore[method-assign]
        host, port, _ = vast_mod.wait_for_instance_ssh(client, 7010, boot_timeout=30)
        self.assertEqual(host, "mock.vast.test")
        self.assertEqual(port, 22010)
        self.assertEqual(calls["n"], 2)


class ContainerfileVastTests(unittest.TestCase):
    def test_containerfile_vast_global_cuda_arg_and_shell_env(self) -> None:
        text = (REPO_ROOT / "Containerfile.vast").read_text(encoding="utf-8")
        lines = text.splitlines()

        first_from_idx = next(i for i, line in enumerate(lines) if line.startswith("FROM "))
        cuda_arg_global = any(line.startswith("ARG CUDA_TAG=") for line in lines[:first_from_idx])
        self.assertTrue(cuda_arg_global, "ARG CUDA_TAG= must be declared before the first FROM")

        self.assertIn("FROM nvcr.io/nvidia/cuda:${CUDA_TAG}-runtime-ubuntu24.04", lines)

        final_from_idx = max(i for i, line in enumerate(lines) if line.startswith("FROM "))
        final_stage = lines[final_from_idx:]
        meta_idx = next(i for i, line in enumerate(final_stage) if "/opt/bench-image-meta.json" in line)
        self.assertIn("ARG CUDA_TAG", final_stage[:meta_idx])
        self.assertNotIn("ARG CUDA_TAG=13.0.2", final_stage[:meta_idx])

        self.assertIn("ARG BASALT_VERSION=v0.12.0", text)
        self.assertIn("/etc/profile.d/xspace-env.sh", text)
        self.assertIn("/etc/environment", text)
        self.assertIn("/opt/basalt/bin", text)
        self.assertIn("/opt/bench-scripts", text)
        self.assertNotIn("set -euo pipefail", text)

    def test_containerfile_vast_basalt_main_structure(self) -> None:
        text = (REPO_ROOT / "Containerfile.vast.basalt-main").read_text(encoding="utf-8")
        lines = text.splitlines()

        first_from_idx = next(i for i, line in enumerate(lines) if line.startswith("FROM "))
        preamble = lines[:first_from_idx]
        self.assertTrue(any(line.startswith("ARG CUDA_TAG=") for line in preamble))
        self.assertIn("ARG BASALT_REF=main", preamble)
        self.assertIn("ARG BASALT_MODELS=qwen4exp;museglimmer;mistral5", preamble)

        self.assertIn("FROM nvcr.io/nvidia/cuda:${CUDA_TAG}-devel-ubuntu24.04 AS basalt-builder", lines)
        self.assertIn("FROM nvcr.io/nvidia/cuda:${CUDA_TAG}-runtime-ubuntu24.04", lines)

        final_from_idx = max(i for i, line in enumerate(lines) if line.startswith("FROM "))
        final_stage = lines[final_from_idx:]
        self.assertEqual(final_stage[0], "FROM nvcr.io/nvidia/cuda:${CUDA_TAG}-runtime-ubuntu24.04")
        meta_idx = next(i for i, line in enumerate(final_stage) if "/opt/bench-image-meta.json" in line)
        self.assertIn("ARG CUDA_TAG", final_stage[:meta_idx])
        self.assertNotIn("ARG CUDA_TAG=13.0.2", final_stage[:meta_idx])

        self.assertIn("CMAKE_CUDA_ARCHITECTURES=120", text)
        self.assertIn("BASALT_CUDA_RUNPATH=OFF", text)
        self.assertIn("BASALT_PYTHON_ENV=OFF", text)
        self.assertIn("tools/package_release.py", text)
        self.assertIn("/etc/profile.d/xspace-env.sh", text)
        self.assertIn("/etc/environment", text)
        self.assertIn("/opt/basalt/bin", text)
        self.assertIn("/opt/bench-scripts", text)
        self.assertNotIn("set -euo pipefail", text)


class PlaywrightWorkersTests(unittest.TestCase):
    def test_recommended_playwright_workers_scaling(self) -> None:
        suite_mod = load_module("run_vast_suite_pw", RUN_SUITE)
        self.assertEqual(suite_mod.recommended_playwright_workers({"cpuCount": 256, "ramMiB": 503 * 1024}), 16)
        self.assertEqual(suite_mod.recommended_playwright_workers({"cpuCount": 16, "ramMiB": 32 * 1024}), 8)
        self.assertEqual(suite_mod.recommended_playwright_workers({"cpuCount": 4, "ramMiB": 8 * 1024}), 4)
        self.assertEqual(suite_mod.recommended_playwright_workers({}), 4)

    def test_basalt_conversation_cache_and_subagent_concurrency_defaults(self) -> None:
        suite_mod = load_module("run_vast_suite_basalt_tuning", RUN_SUITE)
        self.assertEqual(suite_mod.recommended_conversation_cache_mib({}), 0)
        self.assertEqual(suite_mod.recommended_conversation_cache_mib({"ramMiB": 48 * 1024}), 0)
        self.assertEqual(suite_mod.recommended_conversation_cache_mib({"ramMiB": 64 * 1024}), 8192)
        self.assertEqual(suite_mod.recommended_conversation_cache_mib({"ramMiB": 128 * 1024}), 16384)
        self.assertEqual(suite_mod.recommended_conversation_cache_mib({"ramMiB": 256 * 1024}), 32768)

        base_spec = {
            "modelId": "Demo-Model",
            "port": 8001,
            "basaltEngine": {"kv": "int8", "max-context": 262144},
            "basaltServer": {},
        }
        cfg_big = suite_mod.build_basalt_config(base_spec, Path("/models/a.basalt"), hardware={"ramMiB": 192 * 1024})
        self.assertEqual(cfg_big["engine"]["conversation-cache-mib"], 32768)
        self.assertEqual(cfg_big["engine"]["conversation-cache-eviction"], "value")
        self.assertEqual(suite_mod.recommended_subagent_concurrency(cfg_big), 1)

        # Explicit 0 in manifest must be preserved (opt-out)
        opt_out_spec = {
            **base_spec,
            "basaltEngine": {"kv": "int8", "conversation-cache-mib": 0, "max-running": 3},
        }
        cfg_opt_out = suite_mod.build_basalt_config(opt_out_spec, Path("/models/a.basalt"), hardware={"ramMiB": 256 * 1024})
        self.assertEqual(cfg_opt_out["engine"]["conversation-cache-mib"], 0)
        self.assertNotIn("conversation-cache-eviction", cfg_opt_out["engine"])
        self.assertEqual(suite_mod.recommended_subagent_concurrency(cfg_opt_out), 3)

    def test_16gb_ram_offload_cgroup_sizing_and_basalt_log_parsing(self) -> None:
        suite_mod = load_module("run_vast_suite_16gb", RUN_SUITE)
        # Shared Vast host reports 192 GiB in /proc/meminfo, but container cgroup is capped at 48 GiB on a 16 GB GPU
        hw_16g_cgroup = {
            "gpus": [{"name": "NVIDIA GeForce RTX 5060 Ti", "memoryMiB": 16303}],
            "cpuCount": 64,
            "cgroupCpuQuota": 12.0,
            "effectiveCpuCount": 12,
            "ramMiB": 192 * 1024,
            "cgroupRamMiB": 48 * 1024,
            "effectiveRamMiB": 48 * 1024,
        }
        self.assertEqual(suite_mod.effective_ram_mib(hw_16g_cgroup), 48 * 1024)
        self.assertEqual(suite_mod.effective_cpu_count(hw_16g_cgroup), 12)
        self.assertEqual(suite_mod.recommended_conversation_cache_mib(hw_16g_cgroup), 0)
        self.assertEqual(suite_mod.recommended_ram_reserve_mib(hw_16g_cgroup), 10240)
        self.assertEqual(suite_mod.recommended_playwright_workers(hw_16g_cgroup), 6)

        base_spec = {
            "modelId": "Qwen4-35B-A3B-NVFP4",
            "port": 8001,
            "basaltEngine": {"kv": "int8", "max-context": 262144, "vision": "dynamic", "ple-io": "direct"},
            "basaltServer": {},
        }
        cfg_16g = suite_mod.build_basalt_config(base_spec, Path("/models/qwen4.basalt"), hardware=hw_16g_cgroup)
        self.assertNotIn("conversation-cache-mib", cfg_16g["engine"])
        self.assertEqual(cfg_16g["engine"]["ram-reserve-mib"], 10240)
        self.assertEqual(cfg_16g["engine"]["ple-io"], "direct")

        # Cgroup v2/v1 file readers
        with tempfile.TemporaryDirectory() as tmp:
            cg = Path(tmp)
            (cg / "memory.max").write_text(str(48 * 1024 * 1024 * 1024) + "\n", encoding="utf-8")
            (cg / "cpu.max").write_text("1200000 100000\n", encoding="utf-8")
            self.assertEqual(suite_mod._read_cgroup_ram_mib(cg), 48 * 1024)
            self.assertEqual(suite_mod._read_cgroup_cpu_quota(cg), 12.0)

            # Basalt server log + totals.json parsers
            srv_log = cg / "qwen4-server.log"
            srv_log.write_text(
                "\n".join([
                    "[server] warning: this CPU has no AVX-512: the expert kernels run on AVX-2",
                    "[server] auto     ram-experts=19.2GB pool-affinity=auto pool=11",
                    "[server] ram      floor 10.0 GiB (0.0 file cache) of 44.0 GiB free, 0.0 GiB experts on SSD",
                    "[server] loaded   30.9GiB 14.2s  cuda0=11.7GiB ram=19.2GiB",
                ]) + "\n",
                encoding="utf-8",
            )
            placement = suite_mod.parse_basalt_server_log(srv_log)
            self.assertEqual(placement["cuda0GiB"], 11.7)
            self.assertEqual(placement["ramGiB"], 19.2)
            self.assertEqual(placement["ssdExpertsGiB"], 0.0)
            self.assertEqual(placement["poolWorkers"], 11)
            self.assertTrue(placement["cpuAvx512Warning"])

            cfg_file = cg / "qwen4-basalt-config.json"
            cfg_file.with_suffix(".totals.json").write_text(
                json.dumps({
                    "requests": 100,
                    "prompt": 500000,
                    "reused": 450000,
                    "written": 20000,
                    "prompt_ms": 10000.0,
                    "decode_ms": 200000.0,
                }),
                encoding="utf-8",
            )
            totals = suite_mod.read_basalt_totals(cfg_file)
            self.assertEqual(totals["inferenceSeconds"], 210.0)
            self.assertEqual(totals["avgDecodeTokPerSec"], 100.0)
            self.assertEqual(totals["avgPromptTokPerSec"], 5000.0)


class MultiGpuAndCostMatrixTests(unittest.TestCase):
    def setUp(self) -> None:
        self.state = MockVastState()
        handler_cls = type("BoundMockVastHandlerMatrix", (MockVastHandler,), {"state": self.state})
        self.server = ReusableTCPServer(("127.0.0.1", 0), handler_cls)
        self.port = self.server.server_address[1]
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.api_base = f"http://127.0.0.1:{self.port}"

    def tearDown(self) -> None:
        self.server.shutdown()
        self.server.server_close()

    def test_blackwell_multi_gpu_filters_and_cost_matrix_dry_run_and_report(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            home = root / "home"
            (home / ".ssh").mkdir(parents=True, exist_ok=True)
            (home / "VAST").write_text("test-vast-secret-key\n", encoding="utf-8")
            (home / "HF_VAST").write_text("hf_test_secret_token\n", encoding="utf-8")
            (home / ".ssh" / "id_ed25519").write_text("fake-private-key\n", encoding="utf-8")
            env = dict(os.environ)
            env["HOME"] = str(home)
            env.pop("VAST_API_KEY", None)
            env.pop("HF_TOKEN", None)

            # Searching 5060ti excludes 8GB (201) and with --min-pcie-bw 10 excludes PCIe 3.0 x8 (202)
            proc_5060 = subprocess.run(
                [
                    sys.executable, str(VAST_RUN),
                    "--api-base", self.api_base,
                    "search",
                    "--gpu", "5060ti",
                    "--min-ram", "48",
                    "--min-pcie-bw", "10",
                ],
                env=env,
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(proc_5060.returncode, 0, proc_5060.stderr)
            self.assertIn("203", proc_5060.stdout)
            self.assertIn("204", proc_5060.stdout)
            self.assertNotIn(" 201 ", f" {proc_5060.stdout} ")
            self.assertNotIn(" 202 ", f" {proc_5060.stdout} ")

            # Cost matrix dry-run across 5060ti (2 trials) + 5070ti + 5080 + 5090 (1 trial each -> 1 trial across all 4 GPUs)
            campaign_dir = root / "campaign"
            proc_dry = subprocess.run(
                [
                    sys.executable, str(COST_MATRIX),
                    "--api-base", self.api_base,
                    "run",
                    "--campaign-dir", str(campaign_dir),
                    "--gpus", "5060ti,5070ti,5080,5090",
                    "--trials", "1",
                    "--min-ram", "48",
                    "--min-pcie-bw", "10",
                    "--min-cpu-cores", "8",
                    "--dry-run",
                    "--json",
                ],
                env=env,
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(proc_dry.returncode, 0, f"stderr:\n{proc_dry.stderr}\nstdout:\n{proc_dry.stdout}")
            plan = json.loads(proc_dry.stdout)
            self.assertTrue(plan["dryRun"])
            self.assertEqual(len(plan["planned"]), 4)
            selected_ids = {p["gpu"]: p["selectedOffer"]["id"] for p in plan["planned"]}
            self.assertEqual(selected_ids["RTX_5060_Ti"], 203)
            self.assertEqual(selected_ids["RTX_5070_Ti"], 205)
            self.assertEqual(selected_ids["RTX_5080"], 206)
            self.assertEqual(selected_ids["RTX_5090"], 111)

            # Two trials on 5060ti pick two DISTINCT physical machines (3103 and 3104)
            proc_2t = subprocess.run(
                [
                    sys.executable, str(COST_MATRIX),
                    "--api-base", self.api_base,
                    "run",
                    "--campaign-dir", str(root / "campaign-2t"),
                    "--gpus", "5060ti",
                    "--trials", "2",
                    "--min-ram", "48",
                    "--min-pcie-bw", "10",
                    "--dry-run",
                    "--json",
                ],
                env=env,
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(proc_2t.returncode, 0, proc_2t.stderr)
            plan_2t = json.loads(proc_2t.stdout)
            machines = [p["selectedOffer"]["machine_id"] for p in plan_2t["planned"]]
            self.assertEqual(sorted(machines), [3103, 3104])

            # Test report generation on synthetic synced trial runs
            runs_dir = campaign_dir / "runs"
            for slug, gpu_req, gpu_name, mach, dph_base, m1_s, inf_s, dec_tps, cuda_g, ram_g in [
                ("qwen4-rtx5060ti-t1-v4-abc1234", "RTX_5060_Ti", "RTX 5060 Ti", 3103, 0.187, 3600, 2700.0, 95.0, 11.5, 19.4),
                ("qwen4-rtx5090-t1-v4-abc1234", "RTX_5090", "RTX 5090", 3003, 0.640, 1500, 600.0, 580.0, 19.1, 11.8),
            ]:
                rdir = runs_dir / slug
                (rdir / "eval").mkdir(parents=True, exist_ok=True)
                (rdir / "eval" / "summary.json").write_text(json.dumps({"allGatesPassed": True}), encoding="utf-8")
                (rdir / "meta.json").write_text(
                    json.dumps({
                        "benchVersion": "v4",
                        "harnessCommitShort": "abc1234",
                        "modelId": "Qwen4-35B-A3B-NVFP4",
                        "completedAt": "2026-12-30T12:00:00+00:00",
                        "milestones": {
                            "m1": {
                                "piExitCode": 0,
                                "durationSeconds": m1_s,
                                "checks": {"check": 0, "lint": 0, "test": 0, "build": 0},
                                "roles": {"remediationRoundsRun": 1},
                            }
                        },
                        "localInference": {
                            "basaltVersion": "v0.12.0",
                            "playwrightWorkers": 6,
                            "hardware": {
                                "gpus": [{"name": f"NVIDIA GeForce {gpu_name}", "memoryMiB": 16384 if "5060" in gpu_name else 32607}],
                                "cpuModel": "AMD Ryzen 9 9950X",
                                "avx512": True,
                                "ramMiB": 65536,
                                "effectiveRamMiB": 65536,
                                "effectiveCpuCount": 16,
                            },
                            "basaltPlacement": {"cuda0GiB": cuda_g, "ramGiB": ram_g, "ssdExpertsGiB": 0.0, "poolWorkers": 14},
                            "basaltTotals": {"inferenceSeconds": inf_s, "writtenTokens": 50000, "avgDecodeTokPerSec": dec_tps, "avgPromptTokPerSec": 10000.0},
                        },
                        "vast": {
                            "instanceId": 9000 + mach,
                            "offerId": 5000 + mach,
                            "machineId": mach,
                            "hostId": 4000,
                            "requestedGpu": gpu_req,
                            "offerHardware": {
                                "gpuName": gpu_name,
                                "cpuName": "AMD Ryzen 9 9950X",
                                "cpuCoresEffective": 16.0,
                                "cpuRamMiB": 64000,
                                "moboName": "X870E",
                                "inferredRamPlatform": "DDR5 (AM5/sTR5)",
                                "pciGen": 5.0,
                                "gpuLanes": 8 if "5060" in gpu_name else 16,
                                "pcieBwGBs": 25.4 if "5060" in gpu_name else 50.6,
                                "verification": "verified",
                                "geolocation": "US",
                            },
                            "pricing": {
                                "dphBase": dph_base,
                                "effectiveDphWithDisk": dph_base + 0.03,
                                "storageCostPerGbMo": 0.20,
                                "inetDownCostPerGb": 0.0026,
                            },
                            "timings": {
                                "m1DurationSeconds": m1_s,
                                "inferenceSeconds": inf_s,
                                "nonInferenceSeconds": m1_s - inf_s,
                                "inferenceShare": round(inf_s / m1_s, 4),
                            },
                            "costs": {
                                "m1ComputeCostUsd": round((m1_s / 3600.0) * dph_base, 5),
                                "m1ComputeAndDiskCostUsd": round((m1_s / 3600.0) * (dph_base + 0.03), 5),
                                "allInWallComputeAndDiskCostUsd": round(((m1_s + 300) / 3600.0) * (dph_base + 0.03), 5),
                                "estAllInTotalCostUsd": round(((m1_s + 300) / 3600.0) * (dph_base + 0.03) + 0.09, 5),
                            },
                        },
                    }),
                    encoding="utf-8",
                )

            proc_rep = subprocess.run(
                [sys.executable, str(COST_MATRIX), "report", "--campaign-dir", str(campaign_dir)],
                env=env,
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(proc_rep.returncode, 0, proc_rep.stderr)
            res_json = json.loads((campaign_dir / "results.json").read_text(encoding="utf-8"))
            self.assertEqual(res_json["totalTrials"], 2)
            by_gpu = {s["gpuSlug"]: s for s in res_json["summaryByGpu"]}
            self.assertAlmostEqual(by_gpu["rtx5060ti"]["meanM1ComputeCostUsd"], 0.187, places=3)
            self.assertAlmostEqual(by_gpu["rtx5090"]["meanM1ComputeCostUsd"], 0.26667, places=3)
            self.assertAlmostEqual(by_gpu["rtx5060ti"]["meanInferenceShare"], 0.75, places=2)
            self.assertAlmostEqual(by_gpu["rtx5090"]["meanInferenceShare"], 0.40, places=2)
            self.assertTrue((campaign_dir / "results.csv").is_file())
            md_text = (campaign_dir / "RESULTS.md").read_text(encoding="utf-8")
            self.assertIn("RTX 5060 Ti 16GB", md_text)
            self.assertIn("RTX 5090 32GB", md_text)
            self.assertIn("Break-Even $/hr Multipliers", md_text)
            self.assertIn("pricingModel", res_json)
            raw_mat = res_json["pricingModel"]["raw"]["pairwiseMultiplier"]
            # 5060 Ti ran 3600s, 5090 ran 1500s -> 5090 beats 5060 Ti up to 2.40x $/hr
            self.assertAlmostEqual(raw_mat["rtx5090"]["rtx5060ti"], 2.4, places=3)

            proc_adv = subprocess.run(
                [
                    sys.executable, str(COST_MATRIX), "advise",
                    "--campaign-dir", str(campaign_dir),
                    "--mode", "raw",
                    "--prices", "5060ti=0.15,5090=0.28",
                    "--json",
                ],
                env=env,
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(proc_adv.returncode, 0, proc_adv.stderr)
            adv = json.loads(proc_adv.stdout)
            self.assertEqual(adv["best"]["gpuSlug"], "rtx5090")
            thresh_5090 = next(t for t in adv["thresholds"] if t["gpuSlug"] == "rtx5090")
            self.assertAlmostEqual(thresh_5090["maxDphToBeatAnchor"], 0.36, places=3)
            self.assertTrue(thresh_5090["beatsAnchor"])

    def test_expanded_blackwell_and_multi_gpu_split_support(self) -> None:
        vast_mod = load_module("vast_run_multi", VAST_RUN)
        suite_mod = load_module("run_vast_suite_multi", RUN_SUITE)
        matrix_mod = load_module("run_vast_cost_matrix_multi", COST_MATRIX)

        for alias, expected_norm in (
            ("5070", "rtx_5070"),
            ("pro4000", "rtx_pro_4000"),
            ("pro4000sff", "rtx_pro_4000_sff"),
            ("pro4500", "rtx_pro_4500"),
            ("pro5000", "rtx_pro_5000"),
            ("pro6000maxq", "rtx_pro_6000_max_q"),
            ("pro6000s", "rtx_pro_6000_s"),
            ("pro6000ws", "rtx_pro_6000_ws"),
            ("6000d", "rtx_6000d"),
        ):
            norm, _ = vast_mod.resolve_gpu_spec(alias)
            self.assertEqual(norm, expected_norm)

        gpus = matrix_mod.parse_gpu_list("2x5060ti,2x5070,pro4000,pro6000ws", vast_mod)
        manifest = matrix_mod.build_matrix_manifest(
            gpus=gpus,
            trials=1,
            model_slug="muse-glimmer",
            model_id="Muse-Glimmer-1.5-30B-NVFP4",
            hf_repo="jesdga/Muse-Glimmer-1.5-Basalt",
            hf_file="Muse-Glimmer-1.5-30B-NVFP4.basalt",
            from_milestone=1,
            to_milestone=1,
            thinking="high",
            skip_roles=False,
            min_ram_gb=32.0,
            disk_gb=80.0,
            min_pcie_bw=None,
            min_cpu_cores=None,
            max_inet_down_cost=0.02,
            max_storage_cost=None,
            kv="int8",
            ple_io="none",
        )
        self.assertNotIn("ple-io", manifest["defaults"]["basaltEngine"])
        by_name = {r["name"]: r for r in manifest["runs"]}
        r_dual = by_name["muse-glimmer-2xrtx5060ti-t1"]
        self.assertEqual(r_dual["numGpus"], 2)
        self.assertEqual(r_dual["extraServerArgs"], ["--gpu", "0,1", "--gpu-mode", "split"])
        r_single = by_name["muse-glimmer-rtxpro4000-t1"]
        self.assertNotIn("numGpus", r_single)
        self.assertNotIn("extraServerArgs", r_single)

        # Single-run manifest strips numGpus for compatibility with existing container images
        sliced = suite_mod.build_single_run_manifest(manifest, "muse-glimmer-2xrtx5060ti-t1")
        self.assertNotIn("numGpus", sliced["runs"][0])
        self.assertEqual(sliced["runs"][0]["extraServerArgs"], ["--gpu", "0,1", "--gpu-mode", "split"])

        # build_basalt_config forwards gpu-mode / gpu-share into models[0]
        cfg = suite_mod.build_basalt_config(
            {
                "modelId": "Muse-Glimmer-1.5-30B-NVFP4",
                "port": 8001,
                "basaltEngine": {"gpu": "0,1", "gpu-mode": "split", "gpu-share": "1,1", "kv": "int8"},
                "basaltServer": {},
            },
            Path("/tmp/model.basalt"),
        )
        self.assertEqual(cfg["models"][0]["gpu"], "0,1")
        self.assertEqual(cfg["models"][0]["gpu-mode"], "split")
        self.assertEqual(cfg["models"][0]["gpu-share"], "1,1")
        self.assertNotIn("gpu-mode", cfg["engine"])
        self.assertNotIn("gpu-share", cfg["engine"])

        # _search_kwargs_for_requirements honors spec.numGpus
        ns = argparse.Namespace(
            gpu="RTX_5060_Ti", num_gpus=1, min_gpus=None, min_gpu_ram=None, min_vram=None,
            max_dph=None, min_cuda=13.0, min_driver="580.95.05", min_inet_down=200.0,
            min_reliability=0.95, min_pcie_bw=None, min_cpu_cores=None,
            max_inet_down_cost=None, max_storage_cost=None, exclude_country="CN",
            exclude_machine=None, exclude_host=None, unverified=False, limit=100,
        )
        sk = vast_mod._search_kwargs_for_requirements(ns, min_ram_gb=32.0, disk_gb=80.0, spec=r_dual)
        self.assertEqual(sk["num_gpus"], 2)

        # parse_per_gpu_float_map accepts multi-GPU prefixes
        dph_map = matrix_mod.parse_per_gpu_float_map("2x5060ti=0.35,pro4000=0.30", vast_mod)
        self.assertEqual(dph_map["2xrtx_5060_ti"], 0.35)
        self.assertEqual(dph_map["rtx_pro_4000"], 0.30)


class ActualChargesTests(unittest.TestCase):
    def setUp(self) -> None:
        self.vast_mod = load_module("vast_run_charges", VAST_RUN)

    def test_parse_instance_charge_summary_aggregates_multi_day_rows(self) -> None:
        rows = [
            {
                "source": "instance-12345",
                "amount": 1.25,
                "items": [
                    {"type": "gpu", "amount": 0.50, "description": "2.0 hours at $0.250/hour"},
                    {"type": "disk", "amount": 0.10, "description": "2.0 hours at $0.050/hour"},
                    {"type": "bwd", "amount": 0.60, "description": "30.0 GB Downloaded at $0.020/GB"},
                    {"type": "bwu", "amount": 0.02, "description": "1.0 GB Uploaded at $0.020/GB"},
                    {"type": "misc", "amount": 0.03, "description": "other"},
                ],
            },
            {
                "source": "instance-12345",
                "amount": 0.35,
                "items": [
                    {"type": "gpu", "amount": 0.25, "description": "1.0 hours at $0.250/hour"},
                    {"type": "bwd", "amount": 0.10, "description": "5.5 GB Downloaded at $0.018/GB"},
                ],
            },
            {
                "source": "instance-99999",
                "amount": 9.99,
                "items": [{"type": "gpu", "amount": 9.99, "description": "ignore"}],
            },
        ]
        summary = self.vast_mod.parse_instance_charge_summary(rows, 12345, fetched_at="2027-01-01T00:00:00+00:00")
        self.assertIsNotNone(summary)
        self.assertEqual(summary["instanceId"], 12345)
        self.assertEqual(summary["chargeRows"], 2)
        self.assertAlmostEqual(summary["totalUsd"], 1.60)
        self.assertAlmostEqual(summary["gpuUsd"], 0.75)
        self.assertAlmostEqual(summary["diskUsd"], 0.10)
        self.assertAlmostEqual(summary["downloadUsd"], 0.70)
        self.assertAlmostEqual(summary["uploadUsd"], 0.02)
        self.assertAlmostEqual(summary["otherUsd"], 0.03)
        self.assertAlmostEqual(summary["downloadGb"], 35.5)
        self.assertAlmostEqual(summary["uploadGb"], 1.0)
        self.assertIsNone(self.vast_mod.parse_instance_charge_summary(rows, 55555))

    def test_fetch_instance_charges_paginates_with_select_filters(self) -> None:
        client = self.vast_mod.VastClient("fake-key")
        seen_paths: list[str] = []

        def fake_request(method: str, path: str, payload=None, *, api_version: str = "v0"):
            self.assertEqual(method, "GET")
            self.assertEqual(api_version, "v0")
            seen_paths.append(path)
            if len(seen_paths) == 1:
                return {"results": [{"source": "instance-1", "amount": 0.5, "items": []}], "next_token": "tok2"}
            return {"results": [{"source": "instance-2", "amount": 0.8, "items": []}], "next_token": None}

        client._request = fake_request  # type: ignore[method-assign]
        rows = client.fetch_instance_charges(1000, 2000, limit=100)
        self.assertEqual(len(rows), 2)
        self.assertIn("select_filters=", seen_paths[0])
        self.assertIn("after_token=tok2", seen_paths[1])

    def test_build_vast_meta_record_and_reconcile_costs_cli(self) -> None:
        actual = {
            "instanceId": 4242,
            "fetchedAt": "2027-01-01T00:00:00+00:00",
            "totalUsd": 1.23,
            "gpuUsd": 0.90,
            "diskUsd": 0.10,
            "downloadUsd": 0.22,
            "uploadUsd": 0.01,
            "otherUsd": 0.0,
            "downloadGb": 20.0,
            "uploadGb": 0.5,
            "chargeRows": 1,
        }
        rec = self.vast_mod.build_vast_meta_record(
            instance_id=4242,
            offer={"id": 1, "dph_base": 0.25, "dph_total": 0.26, "storage_cost": 0.2, "inet_down_cost": 0.01},
            instance_info=None,
            requested_gpu="RTX_5080",
            label="test",
            disk_gb=120.0,
            created_at="2026-12-31T00:00:00+00:00",
            ssh_ready_at="2026-12-31T00:02:00+00:00",
            destroyed_at="2026-12-31T01:00:00+00:00",
            total_wall_seconds=3600.0,
            boot_and_ssh_seconds=120.0,
            actual_charges=actual,
        )
        self.assertEqual(rec["actualCharges"], actual)

        with tempfile.TemporaryDirectory() as tmp:
            runs_dir = Path(tmp) / "runs"
            run_dir = runs_dir / "qwen4-test-v4-abc1234"
            run_dir.mkdir(parents=True)
            meta_path = run_dir / "meta.json"
            meta_path.write_text(
                json.dumps({
                    "vast": {
                        "instanceId": 4242,
                        "pricing": {"dphBase": 0.25},
                        "timings": {
                            "createdAt": "2026-12-31T00:00:00+00:00",
                            "destroyedAt": "2026-12-31T01:00:00+00:00",
                        },
                        "costs": {"estAllInTotalCostUsd": 1.30},
                    }
                }),
                encoding="utf-8",
            )
            fake_rows = [
                {
                    "source": "instance-4242",
                    "amount": 1.23,
                    "items": [
                        {"type": "gpu", "amount": 0.90, "description": "3.6 hours at $0.250/hour"},
                        {"type": "disk", "amount": 0.10, "description": "3.6 hours at $0.028/hour"},
                        {"type": "bwd", "amount": 0.22, "description": "20.0 GB Downloaded at $0.011/GB"},
                        {"type": "bwu", "amount": 0.01, "description": "0.5 GB Uploaded at $0.011/GB"},
                    ],
                }
            ]
            with (
                mock.patch.object(self.vast_mod, "load_api_key", return_value="fake"),
                mock.patch.object(self.vast_mod.VastClient, "fetch_instance_charges", return_value=fake_rows),
            ):
                rc = self.vast_mod.main(["reconcile-costs", "--runs-dir", str(runs_dir), "--dry-run"])
                self.assertEqual(rc, 0)
                self.assertNotIn("actualCharges", json.loads(meta_path.read_text())["vast"])

                rc = self.vast_mod.main(["reconcile-costs", "--runs-dir", str(runs_dir)])
                self.assertEqual(rc, 0)
                updated = json.loads(meta_path.read_text())["vast"]
                self.assertEqual(updated["pricing"], {"dphBase": 0.25})
                self.assertEqual(updated["costs"], {"estAllInTotalCostUsd": 1.30})
                self.assertAlmostEqual(updated["actualCharges"]["totalUsd"], 1.23)
                self.assertAlmostEqual(updated["actualCharges"]["downloadGb"], 20.0)


class CostCampaignAutoPickTests(unittest.TestCase):
    def setUp(self) -> None:
        self.vast_mod = load_module("vast_run_autopick", VAST_RUN)

    def test_parse_slug_and_load_real_campaigns(self) -> None:
        parsed_single = self.vast_mod.parse_cost_tier_slug("rtxpro4000")
        self.assertIsNotNone(parsed_single)
        self.assertEqual(parsed_single[1]["canonical"], "RTX_PRO_4000")
        self.assertEqual(parsed_single[2], 1)

        parsed_dual = self.vast_mod.parse_cost_tier_slug("2xrtx5060ti")
        self.assertIsNotNone(parsed_dual)
        self.assertEqual(parsed_dual[1]["canonical"], "RTX_5060_Ti")
        self.assertEqual(parsed_dual[2], 2)

        for camp in ("qwen4-35b-m1", "mistral5-nano-m1", "muse-glimmer-1.5-m1"):
            tiers = self.vast_mod.load_cost_campaign_tiers(camp)
            self.assertGreaterEqual(len(tiers), 4)
            self.assertTrue(all(t["normHours"] > 0 for t in tiers))

    def test_acquire_best_by_cost_picks_lowest_predicted_cost_and_injects_split(self) -> None:
        tiers = [
            {
                "slug": "rtx5070ti",
                "label": "RTX 5070 Ti 16GB",
                "gpuNorm": "rtx_5070_ti",
                "gpuSpec": self.vast_mod.SUPPORTED_GPUS["rtx_5070_ti"],
                "numGpus": 1,
                "normHours": 1.78,
            },
            {
                "slug": "rtx5090",
                "label": "RTX 5090 32GB",
                "gpuNorm": "rtx_5090",
                "gpuSpec": self.vast_mod.SUPPORTED_GPUS["rtx_5090"],
                "numGpus": 1,
                "normHours": 0.83,
            },
            {
                "slug": "2xrtx5060ti",
                "label": "2x RTX 5060 Ti 16GB",
                "gpuNorm": "rtx_5060_ti",
                "gpuSpec": self.vast_mod.SUPPORTED_GPUS["rtx_5060_ti"],
                "numGpus": 2,
                "normHours": 2.40,
            },
        ]

        offers_by_query = {
            ("RTX_5070_Ti", 1): [{"id": 101, "machine_id": 1, "host_id": 1, "dph_base": 0.34, "dph_total": 0.35, "storage_cost": 0.0}],
            ("RTX_5090", 1): [{"id": 202, "machine_id": 2, "host_id": 2, "dph_base": 0.60, "dph_total": 0.61, "storage_cost": 0.0}],
            ("RTX_5060_Ti", 2): [{"id": 303, "machine_id": 3, "host_id": 3, "dph_base": 0.25, "dph_total": 0.26, "storage_cost": 0.0}],
        }

        class FakeClient:
            def search_offers(self, **kw):
                return list(offers_by_query.get((kw["gpu"], kw["num_gpus"]), []))

        alloc = self.vast_mod.OfferAllocator()
        picked = alloc.acquire_best_by_cost(FakeClient(), {"min_ram_gb": 80.0, "disk_gb": 120.0}, tiers, disk_gb=120.0)
        self.assertIsNotNone(picked)
        offer, info = picked
        self.assertEqual(offer["id"], 202)  # 0.61 * 0.83 = $0.506 beats 0.35 * 1.78 = $0.623 and 0.26 * 2.40 = $0.624
        self.assertEqual(info["gpuCanonical"], "RTX_5090")
        self.assertEqual(info["numGpus"], 1)

        # Verify split args injection for dual-GPU wins
        raw_manifest = json.dumps({"schemaVersion": 1, "defaults": {}, "runs": [{"name": "m1"}]})
        self.assertEqual(self.vast_mod.inject_split_server_args(raw_manifest, 1), raw_manifest)
        split_manifest = json.loads(self.vast_mod.inject_split_server_args(raw_manifest, 2))
        self.assertEqual(split_manifest["runs"][0]["extraServerArgs"], ["--gpu", "0,1", "--gpu-mode", "split"])


if __name__ == "__main__":
    unittest.main()
