#!/usr/bin/env python3
"""Behavioral tests for scripts/check-test-determinism.py.

Runs the checker as a subprocess against temporary workspaces (the way the
harness invokes it) and asserts the observable contract: which files are
scanned, which patterns are flagged, the declared sync primitive in messages,
and the disabled paths. Run: python3 scripts/test-check-test-determinism.py
"""

from __future__ import annotations

import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

CHECKER = Path(__file__).parent / "check-test-determinism.py"

POLICY = {
    "tests": {
        "include": ["tests/**", "src/**/*.test.ts"],
        "forbidden": [
            {"pattern": r"waitForTimeout\s*\(", "message": "timing-based wait"},
            {"pattern": r"\bsleep\s*\(", "message": "blind sleep"},
        ],
        "syncPrimitive": "the test seam",
    }
}


def run_checker(workspace: Path, policy: dict | None = POLICY, extra_args: list[str] | None = None):
    if policy is not None:
        (workspace / "harness-policy.json").write_text(json.dumps(policy), encoding="utf-8")
    cmd = [sys.executable, str(CHECKER), str(workspace)]
    if extra_args:
        cmd.extend(extra_args)
    return subprocess.run(cmd, capture_output=True, text=True)


class DeterminismCheckerTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.workspace = Path(self._tmp.name)

    def tearDown(self):
        self._tmp.cleanup()

    def write(self, rel: str, content: str):
        path = self.workspace / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding="utf-8")

    def test_flags_timing_wait_in_test_file_and_names_the_sync_primitive(self):
        self.write("tests/e2e/game.spec.ts", 'await page.waitForTimeout(500);\n')
        result = run_checker(self.workspace)
        self.assertEqual(result.returncode, 1)
        self.assertIn("tests/e2e/game.spec.ts:1:", result.stdout)
        self.assertIn("timing-based wait", result.stdout)
        self.assertIn("use the test seam instead", result.stdout)

    def test_flags_blind_sleep(self):
        self.write("src/lib/engine/game.test.ts", "sleep(100);\n")
        result = run_checker(self.workspace)
        self.assertEqual(result.returncode, 1)
        self.assertIn("blind sleep", result.stdout)

    def test_clean_suite_passes_with_no_output(self):
        self.write(
            "tests/e2e/game.spec.ts",
            'await page.goto("/");\nawait expect(page.locator("body")).toBeVisible();\n',
        )
        result = run_checker(self.workspace)
        self.assertEqual(result.returncode, 0)
        self.assertEqual(result.stdout.strip(), "")

    def test_only_scans_policy_include_globs(self):
        # A timing wait in a non-test source file is not this check's concern.
        self.write("src/lib/engine/game.ts", "export const x = waitForTimeout(1);\n")
        # ... but the same wait in a scanned test file is.
        self.write("tests/e2e/other.spec.ts", "waitForTimeout(2);\n")
        result = run_checker(self.workspace)
        self.assertEqual(result.returncode, 1)
        self.assertIn("tests/e2e/other.spec.ts:1:", result.stdout)
        self.assertNotIn("src/lib/engine/game.ts", result.stdout)

    def test_node_modules_are_never_scanned(self):
        self.write("node_modules/pkg/game.spec.ts", "waitForTimeout(1);\n")
        self.write("tests/e2e/clean.spec.ts", "await page.goto('/');\n")
        result = run_checker(self.workspace)
        self.assertEqual(result.returncode, 0)

    def test_default_include_used_when_policy_declares_none(self):
        policy = {"tests": {"forbidden": [{"pattern": r"waitForTimeout\s*\(", "message": "t"}]}}
        self.write("src/lib/engine/game.test.ts", "waitForTimeout(1);\n")
        self.write("src/lib/engine/game.ts", "waitForTimeout(2);\n")
        result = run_checker(self.workspace, policy=policy)
        self.assertEqual(result.returncode, 1)
        self.assertIn("game.test.ts:1:", result.stdout)
        self.assertNotIn("game.ts:2:", result.stdout)

    def test_missing_policy_disables_check(self):
        result = run_checker(self.workspace, policy=None)
        self.assertEqual(result.returncode, 0)
        self.assertIn("disabled", result.stdout)

    def test_policy_without_tests_section_disables_check(self):
        result = run_checker(self.workspace, policy={"verification": {"command": "true"}})
        self.assertEqual(result.returncode, 0)
        self.assertIn("disabled", result.stdout)

    def test_json_output_is_machine_readable(self):
        self.write("tests/e2e/game.spec.ts", "waitForTimeout(500);\n")
        result = run_checker(self.workspace, extra_args=["--json"])
        self.assertEqual(result.returncode, 1)
        payload = json.loads(result.stdout)
        self.assertEqual(len(payload["violations"]), 1)
        self.assertEqual(payload["violations"][0]["file"], "tests/e2e/game.spec.ts")
        self.assertEqual(payload["violations"][0]["line"], 1)

    def test_multiple_violations_reported_per_line_and_file(self):
        self.write("tests/e2e/game.spec.ts", "waitForTimeout(1);\nsleep(2);\n")
        result = run_checker(self.workspace)
        self.assertEqual(result.returncode, 1)
        self.assertEqual(len(result.stdout.strip().splitlines()), 2)


if __name__ == "__main__":
    unittest.main(verbosity=2)