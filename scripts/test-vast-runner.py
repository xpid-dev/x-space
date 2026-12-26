#!/usr/bin/env python3
"""Offline behavioral tests for --runtime local, run-vast-suite.py (Basalt), and vast-run.py (RTX 5090).

Uses only Python stdlib, temp directories, localhost mock HTTP servers, and
shimmed hf/basalt/ssh/rsync binaries so everything runs fast with zero network or GPU.
"""

from __future__ import annotations

import http.server
import importlib.util
import json
import os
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

REPO_ROOT = Path(__file__).resolve().parent.parent
SCRIPTS_DIR = REPO_ROOT / "scripts"
RUN_BENCH = SCRIPTS_DIR / "run-bench.sh"
RUN_SUITE = SCRIPTS_DIR / "run-vast-suite.py"
VAST_RUN = SCRIPTS_DIR / "vast-run.py"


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
        ]
        self.instances: dict[int, dict[str, Any]] = {}
        self.next_id = 5000
        self.requests: list[tuple[str, str, Any]] = []
        self.create_payloads: list[dict[str, Any]] = []
        self.deleted_ids: list[int] = []
        self.boot_polls = 0
        self.fail_boot_for_offer: set[int] = set()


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
                    "ssh_port": 22022,
                }
                self._send_json(200, {"success": True, "new_contract": inst_id})
                return
        self._send_json(404, {"error": "not found"})

    def do_GET(self) -> None:
        with self.state.lock:
            self.state.requests.append(("GET", self.path, None))
            if self.path.startswith("/api/v1/instances"):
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

    def test_basalt_lifecycle_doctor_hf_download_health_cleanup_and_resume(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            opt = make_fake_opt_dir(root)
            out_dir = root / "out"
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

            suite_file = root / "suite.json"
            suite_file.write_text(json.dumps({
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
                "runs": [
                    {
                        "name": "muse-ok-clean",
                        "modelId": "Muse-Glimmer-1.5-30B-NVFP4",
                        "hfRepo": "jesdga/Muse-Glimmer-1.5-Basalt",
                        "hfFile": "Muse-Glimmer-1.5-30B-NVFP4.basalt",
                        "port": p1,
                        "cleanupModelCache": True,
                    },
                    {
                        "name": "qwen-crash",
                        "modelId": "qwen-crash",
                        "hfRepo": "jesdga/Qwen4-35B-A3B-Basalt",
                        "hfFile": "Qwen4-35B-A3B-NVFP4.basalt",
                        "port": p2,
                        "cleanupModelCache": True,
                    },
                    {
                        "name": "qwen-ok-keep",
                        "modelId": "Qwen4-35B-A3B-NVFP4",
                        "hfRepo": "jesdga/Qwen4-35B-A3B-Basalt",
                        "hfFile": "Qwen4-35B-A3B-NVFP4.basalt",
                        "port": p3,
                        "cleanupModelCache": False,
                    },
                ],
            }), encoding="utf-8")

            env = dict(os.environ)
            env["TEST_EVENTS_LOG"] = str(events_log)
            env["HF_TOKEN"] = "hf_test_secret_token"
            env["PATH"] = f"{fake_bin}:{env['PATH']}"

            proc = subprocess.run(
                [
                    sys.executable, str(RUN_SUITE),
                    "--suite", str(suite_file),
                    "--output-dir", str(out_dir),
                    "--cache-dir", str(cache_dir),
                    "--opt-dir", str(opt),
                    "--health-poll-interval", "0.05",
                ],
                env=env,
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(proc.returncode, 1, f"stderr:\n{proc.stderr}\nstdout:\n{proc.stdout}")

            status = json.loads((out_dir / "suite-status.json").read_text(encoding="utf-8"))
            self.assertEqual(status["state"], "completed_with_errors")
            self.assertTrue(status["doctor"]["ok"])
            by_name = {r["name"]: r for r in status["runs"]}
            self.assertEqual(by_name["muse-ok-clean"]["state"], "completed")
            self.assertEqual(by_name["qwen-crash"]["state"], "failed")
            self.assertIn("boom: basalt simulated crash", by_name["qwen-crash"]["error"])
            self.assertEqual(by_name["qwen-ok-keep"]["state"], "completed")

            events = events_log.read_text(encoding="utf-8").splitlines()
            self.assertEqual(events.count("DOCTOR"), 1)
            self.assertIn("HF_DOWNLOAD:jesdga/Muse-Glimmer-1.5-Basalt:Muse-Glimmer-1.5-30B-NVFP4.basalt:token=yes", events)
            self.assertIn("STOP:Muse-Glimmer-1.5-30B-NVFP4", events)
            self.assertIn("STOP:Qwen4-35B-A3B-NVFP4", events)

            # Cache cleanup honored
            self.assertFalse((cache_dir / "muse-ok-clean").exists())
            self.assertFalse((cache_dir / "qwen-crash").exists())
            self.assertTrue((cache_dir / "shared" / "Qwen4-35B-A3B-NVFP4.basalt").is_file())

            # meta.json enriched with localInference + basaltVersion + basaltConfig
            meta1 = json.loads((out_dir / "runs" / "muse-ok-clean-v4-abcdef1" / "meta.json").read_text(encoding="utf-8"))
            self.assertEqual(meta1["localInference"]["backend"], "basalt")
            self.assertEqual(meta1["localInference"]["basaltVersion"], "basalt v0.11.0 (test)")
            self.assertEqual(meta1["localInference"]["hfRepo"], "jesdga/Muse-Glimmer-1.5-Basalt")
            self.assertEqual(meta1["localInference"]["hfFile"], "Muse-Glimmer-1.5-30B-NVFP4.basalt")
            self.assertEqual(meta1["localInference"]["basaltConfig"]["engine"]["kv"], "int8")
            self.assertEqual(meta1["localInference"]["basaltConfig"]["engine"]["vision"], "dynamic")

            # Verify apiKey=local propagated to milestone runner
            m_txt = (out_dir / "runs" / "muse-ok-clean-v4-abcdef1" / "app" / "milestones.txt").read_text(encoding="utf-8")
            self.assertIn("apiKey=local", m_txt)

            # --resume skips already completed run
            suite_resume = root / "suite-resume.json"
            suite_resume.write_text(json.dumps({
                "schemaVersion": 1,
                "defaults": {"backend": "basalt", "fromMilestone": 1, "toMilestone": 1, "startupTimeoutSeconds": 10},
                "runs": [
                    {
                        "name": "muse-ok-clean",
                        "modelId": "crash-if-run",
                        "hfRepo": "jesdga/Muse-Glimmer-1.5-Basalt",
                        "hfFile": "Muse-Glimmer-1.5-30B-NVFP4.basalt",
                        "port": p1,
                    }
                ],
            }), encoding="utf-8")
            proc2 = subprocess.run(
                [
                    sys.executable, str(RUN_SUITE),
                    "--suite", str(suite_resume),
                    "--output-dir", str(out_dir),
                    "--cache-dir", str(cache_dir),
                    "--opt-dir", str(opt),
                    "--resume",
                ],
                env=env,
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(proc2.returncode, 0, proc2.stderr)
            resumed = json.loads((out_dir / "suite-status.json").read_text(encoding="utf-8"))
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

    def _make_shims(self, root: Path, scenario: str = "success") -> tuple[Path, Path]:
        bin_dir = root / "bin"
        remote_root = root / "remote"
        remote_root.mkdir(parents=True, exist_ok=True)
        poll_file = remote_root / "poll-count.txt"
        poll_file.write_text("0", encoding="utf-8")

        write_executable(
            bin_dir / "ssh",
            f"""\
            #!/usr/bin/env python3
            import json, os, sys
            from pathlib import Path

            remote = Path({str(remote_root)!r})
            scenario = {scenario!r}
            args = sys.argv[1:]
            cmd = args[-1]

            if "xspace-ssh-ok" in cmd:
                print("xspace-ssh-ok")
                sys.exit(0)
            if "mkdir -p" in cmd:
                (remote / "output" / "runs").mkdir(parents=True, exist_ok=True)
                (remote / "output" / "logs").mkdir(parents=True, exist_ok=True)
                sys.exit(0)
            if "/var/lib/xspace/suite.json" in cmd and "cat >" in cmd:
                (remote / "suite.json").write_text(sys.stdin.read(), encoding="utf-8")
                sys.exit(0)
            if "/run/xspace-suite.env" in cmd and "cat >" in cmd:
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
                n = int(poll_path.read_text(encoding="utf-8").strip()) + 1
                poll_path.write_text(str(n), encoding="utf-8")
                r1 = remote / "output" / "runs" / "muse-nvfp4-v4-abcdef1"
                r2 = remote / "output" / "runs" / "qwen-nvfp4-v4-abcdef1"
                if n == 1:
                    r1.mkdir(parents=True, exist_ok=True)
                    (r1 / "meta.json").write_text(json.dumps({{"completedAt": "now"}}), encoding="utf-8")
                    status = {{
                        "state": "running",
                        "runs": [
                            {{"name": "muse-nvfp4", "runDirName": "muse-nvfp4-v4-abcdef1", "state": "completed"}},
                            {{"name": "qwen-nvfp4", "runDirName": "qwen-nvfp4-v4-abcdef1", "state": "running"}},
                        ],
                    }}
                    alive = 1
                else:
                    r2.mkdir(parents=True, exist_ok=True)
                    (r2 / "meta.json").write_text(json.dumps({{"completedAt": "now"}}), encoding="utf-8")
                    final_state = "failed" if scenario == "suite_fail" else "completed"
                    status = {{
                        "state": final_state,
                        "runs": [
                            {{"name": "muse-nvfp4", "runDirName": "muse-nvfp4-v4-abcdef1", "state": "completed"}},
                            {{"name": "qwen-nvfp4", "runDirName": "qwen-nvfp4-v4-abcdef1", "state": "failed" if scenario == "suite_fail" else "completed"}},
                        ],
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
            import shutil, sys
            from pathlib import Path

            remote = Path({str(remote_root)!r})
            src = sys.argv[-2].split(":", 1)[1].lstrip("/")
            dst = Path(sys.argv[-1])
            rel = src.removeprefix("var/lib/xspace/")
            src_path = remote / rel
            dst.mkdir(parents=True, exist_ok=True)
            if src_path.is_dir():
                shutil.copytree(src_path, dst, dirs_exist_ok=True)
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

            # Zero secrets leaked in Vast API PUT payload
            self.assertEqual(len(self.state.create_payloads), 1)
            payload_str = json.dumps(self.state.create_payloads[0])
            self.assertEqual(self.state.create_payloads[0]["runtype"], "ssh")
            self.assertNotIn("hf_test_secret_token", payload_str)
            self.assertNotIn("ds_should_never_be_forwarded", payload_str)
            self.assertNotIn("test-vast-secret-key", payload_str)

            # Remote env file has 0600 permissions, contains ONLY BENCH_IMAGE and HF_TOKEN
            env_file = remote_root / "xspace-suite.env"
            self.assertEqual(stat.S_IMODE(env_file.stat().st_mode), 0o600)
            env_text = env_file.read_text(encoding="utf-8")
            self.assertIn("BENCH_IMAGE=", env_text)
            self.assertIn("HF_TOKEN=", env_text)
            self.assertNotIn("VAST_API_KEY", env_text)
            self.assertNotIn("DEEPSEEK_API_KEY", env_text)

            # Remote launch command sources /etc/profile.d/xspace-env.sh for non-login SSH shells
            launched_cmd = (remote_root / "launched.txt").read_text(encoding="utf-8")
            self.assertIn("/etc/profile.d/xspace-env.sh", launched_cmd)

            # Both runs synced and instance destroyed + verified absent
            self.assertTrue((out_dir / "muse-nvfp4-v4-abcdef1" / "meta.json").is_file())
            self.assertTrue((out_dir / "qwen-nvfp4-v4-abcdef1" / "meta.json").is_file())
            self.assertEqual(self.state.deleted_ids, [5000])
            self.assertEqual(self.state.instances, {})
            self.assertTrue(any(m == "GET" and p.startswith("/api/v1/instances") for m, p, _ in self.state.requests))

            rsync_calls = (remote_root / "rsync-calls.log").read_text(encoding="utf-8").splitlines()
            self.assertTrue(any("muse-nvfp4-v4-abcdef1" in c for c in rsync_calls))
            self.assertTrue(any("qwen-nvfp4-v4-abcdef1" in c for c in rsync_calls))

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

        self.assertIn("/etc/profile.d/xspace-env.sh", text)
        self.assertIn("/etc/environment", text)
        self.assertIn("/opt/basalt/bin", text)
        self.assertIn("/opt/bench-scripts", text)
        self.assertNotIn("set -euo pipefail", text)


if __name__ == "__main__":
    unittest.main()
