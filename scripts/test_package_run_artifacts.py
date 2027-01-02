#!/usr/bin/env python3
"""Behavioral tests for the run-artifact packaging CLI."""

from __future__ import annotations

import hashlib
import json
import subprocess
import sys
import tarfile
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).with_name("package_run_artifacts.py")


class PackageRunArtifactsTest(unittest.TestCase):
    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.run = self.root / "runs" / "model-v1-test"
        (self.run / "sessions").mkdir(parents=True)
        (self.run / "milestones" / "m1").mkdir(parents=True)
        (self.run / "eval" / "logs").mkdir(parents=True)
        (self.run / "app" / "src").mkdir(parents=True)
        (self.run / "app" / "node_modules" / "dependency").mkdir(parents=True)
        (self.run / "meta.json").write_text('{"modelId":"fixture"}\n', encoding="utf-8")
        (self.run / "models.sanitized.json").write_text("{}\n", encoding="utf-8")
        (self.run / "history.bundle").write_bytes(b"bundle-fixture")
        (self.run / "git-log.txt").write_text("commit fixture\n", encoding="utf-8")
        (self.run / "sessions" / "m1.jsonl").write_text("{}\n", encoding="utf-8")
        (self.run / "milestones" / "m1" / "boundary.log").write_text("boundary\n", encoding="utf-8")
        (self.run / "eval" / "logs" / "test.log").write_text("test\n", encoding="utf-8")
        (self.run / "eval" / "summary.json").write_text("{}\n", encoding="utf-8")
        (self.run / "app" / "src" / "index.js").write_text("export {};\n", encoding="utf-8")
        (self.run / "app" / "node_modules" / "dependency" / "index.js").write_text("generated\n", encoding="utf-8")

    def tearDown(self) -> None:
        self.temp.cleanup()

    def invoke(self, *args: str, expected: int = 0) -> subprocess.CompletedProcess[str]:
        result = subprocess.run(
            [sys.executable, str(SCRIPT), *args],
            text=True,
            capture_output=True,
            check=False,
        )
        self.assertEqual(expected, result.returncode, result.stdout + result.stderr)
        return result

    def package(self, output: Path, *extra: str) -> dict:
        self.invoke(
            "--run",
            str(self.run),
            "--output-dir",
            str(output),
            *extra,
        )
        return json.loads((output / "manifest.json").read_text(encoding="utf-8"))

    def test_evidence_archive_excludes_app_and_generated_files(self) -> None:
        output = self.root / "dist"
        manifest = self.package(output)
        entry = manifest["assets"][0]
        archive = output / entry["archive"]
        self.assertTrue(archive.is_file())
        self.assertEqual(hashlib.sha256(archive.read_bytes()).hexdigest(), entry["sha256"])
        self.assertEqual(
            f"{entry['sha256']}  {entry['archive']}\n",
            (output / f"{entry['archive']}.sha256").read_text(encoding="utf-8"),
        )
        with tarfile.open(archive, "r:gz") as bundle:
            names = set(bundle.getnames())
        self.assertIn("model-v1-test/sessions/m1.jsonl", names)
        self.assertIn("model-v1-test/milestones/m1/boundary.log", names)
        self.assertIn("model-v1-test/eval/logs/test.log", names)
        self.assertIn("model-v1-test/history.bundle", names)
        self.assertFalse(any("/app/" in name for name in names))
        self.assertFalse(any("node_modules" in name for name in names))

    def test_include_app_is_opt_in_and_deterministic(self) -> None:
        first = self.root / "first"
        second = self.root / "second"
        self.package(first, "--include-app")
        self.package(second, "--include-app")
        first_entry = json.loads((first / "manifest.json").read_text(encoding="utf-8"))["assets"][0]
        second_entry = json.loads((second / "manifest.json").read_text(encoding="utf-8"))["assets"][0]
        self.assertEqual(first_entry["sha256"], second_entry["sha256"])
        with tarfile.open(first / first_entry["archive"], "r:gz") as bundle:
            names = set(bundle.getnames())
        self.assertIn("model-v1-test/app/src/index.js", names)
        self.assertFalse(any("node_modules" in name for name in names))

    def test_likely_secret_file_is_refused(self) -> None:
        (self.run / "sessions" / ".env").write_text("TOKEN=do-not-package\n", encoding="utf-8")
        result = self.invoke(
            "--run",
            str(self.run),
            "--output-dir",
            str(self.root / "dist"),
            expected=2,
        )
        self.assertIn("likely secret file", result.stderr)
        self.assertFalse((self.root / "dist" / "manifest.json").exists())

    def test_existing_output_is_not_overwritten_by_default(self) -> None:
        output = self.root / "dist"
        self.package(output)
        result = self.invoke(
            "--run",
            str(self.run),
            "--output-dir",
            str(output),
            expected=2,
        )
        self.assertIn("refusing to overwrite", result.stderr)


if __name__ == "__main__":
    unittest.main()
