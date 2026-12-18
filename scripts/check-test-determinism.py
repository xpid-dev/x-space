#!/usr/bin/env python3
"""check-test-determinism.py — reject timing-based waits in the test suite.

Generic mechanism, project configuration (docs/HARNESS-POLICY.md, `tests`
section). Scans the files matching the policy's `tests.include` globs for the
policy's forbidden non-deterministic patterns and reports each violation with
its location. The policy names the project's declared synchronization
primitive (`tests.syncPrimitive`); every violation message points at it —
deterministic or it does not count.

Which patterns are forbidden and which primitive to use is configuration;
this script holds no project knowledge. With no policy file (or no `tests`
section) the check disables itself.

Usage:
  check-test-determinism.py <workspace> [--policy <path>] [--json]

Output: one `path:line: message` line per violation (nothing when clean), so
output can be diffed across runs. Exit code: 0 when clean (or disabled),
1 when violations are found, 2 on usage or policy errors.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

# Directories that never contain project test source, regardless of policy.
ALWAYS_SKIP_DIRS = {"node_modules", ".git"}

# Default include when the policy declares none: universal test-file naming.
DEFAULT_INCLUDE = ["**/*.test.*", "**/*.spec.*"]


def _escape_char(char: str) -> str:
    return re.sub(r"([.*+?^${}()|\[\]\\])", r"\\\1", char)


_glob_cache: dict[str, re.Pattern[str]] = {}


def glob_to_regex(glob: str) -> re.Pattern[str]:
    """Minimal dependency-free glob matcher mirroring the extension lib.

    Supports `**` (any depth), `*` (within one path segment), `?` (one
    character), and `{a,b}` alternatives. Anchored, matched against
    workspace-relative POSIX paths.
    """
    cached = _glob_cache.get(glob)
    if cached is not None:
        return cached
    pattern = glob.rstrip("/")
    out: list[str] = []
    i = 0
    while i < len(pattern):
        char = pattern[i]
        if char == "*":
            if i + 1 < len(pattern) and pattern[i + 1] == "*":
                nxt = i + 2
                if nxt < len(pattern) and pattern[nxt] == "/":
                    nxt += 1
                out.append(".*")
                i = nxt
                continue
            out.append("[^/]*")
            i += 1
        elif char == "?":
            out.append("[^/]")
            i += 1
        elif char == "{":
            end = pattern.find("}", i)
            if end == -1:
                out.append(re.escape("{"))
                i += 1
            else:
                alternatives = "|".join(
                    _escape_char(alt) for alt in pattern[i + 1 : end].split(",")
                )
                out.append(f"(?:{alternatives})")
                i = end + 1
        else:
            out.append(_escape_char(char))
            i += 1
    compiled = re.compile("^" + "".join(out) + "$")
    _glob_cache[glob] = compiled
    return compiled


def matches_any(path_posix: str, globs: list[str]) -> bool:
    return any(glob_to_regex(glob).match(path_posix) for glob in globs)


def load_policy(path: Path) -> dict | None:
    try:
        parsed = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return None
    except json.JSONDecodeError as err:
        raise SystemExit(f"error: invalid policy {path}: {err}") from err
    if not isinstance(parsed, dict):
        raise SystemExit(f"error: policy {path} must be a JSON object")
    return parsed


def collect_test_files(workspace: Path, include: list[str]) -> list[Path]:
    files: list[Path] = []
    for path in sorted(workspace.rglob("*")):
        if not path.is_file():
            continue
        rel_parts = path.relative_to(workspace).parts
        if any(part in ALWAYS_SKIP_DIRS for part in rel_parts):
            continue
        rel = path.relative_to(workspace).as_posix()
        if matches_any(rel, include):
            files.append(path)
    return files


def scan_file(
    path: Path,
    workspace: Path,
    forbidden: list[dict],
    sync_hint: str | None,
) -> list[dict]:
    rel = path.relative_to(workspace).as_posix()
    violations: list[dict] = []
    try:
        text = path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return violations
    for line_no, line in enumerate(text.splitlines(), start=1):
        for rule in forbidden:
            pattern = rule.get("pattern")
            if not isinstance(pattern, str) or pattern == "":
                continue
            try:
                if re.search(pattern, line) is None:
                    continue
            except re.error as err:
                raise SystemExit(f"error: invalid forbidden pattern {pattern!r}: {err}") from err
            message = str(rule.get("message") or "forbidden non-deterministic pattern")
            if sync_hint:
                message = f"{message}; use {sync_hint} instead"
            violations.append(
                {
                    "file": rel,
                    "line": line_no,
                    "pattern": pattern,
                    "message": message,
                }
            )
    return violations


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("workspace", help="project workspace to scan")
    parser.add_argument("--policy", default=None, help="policy path (default: <workspace>/harness-policy.json)")
    parser.add_argument("--json", action="store_true", help="emit JSON instead of text lines")
    args = parser.parse_args(argv)

    workspace = Path(args.workspace).resolve()
    if not workspace.is_dir():
        print(f"error: workspace not found: {workspace}", file=sys.stderr)
        return 2
    policy_path = Path(args.policy) if args.policy else workspace / "harness-policy.json"

    policy = load_policy(policy_path)
    if policy is None:
        print(f"check-test-determinism: no policy at {policy_path} — determinism check disabled.")
        return 0
    section = policy.get("tests")
    if not isinstance(section, dict):
        print("check-test-determinism: no tests section in policy — determinism check disabled.")
        return 0

    forbidden = [rule for rule in section.get("forbidden", []) if isinstance(rule, dict)]
    if not forbidden:
        print("check-test-determinism: no tests.forbidden patterns declared — nothing to check.")
        return 0
    sync_hint = section.get("syncPrimitive")
    if not isinstance(sync_hint, str) or sync_hint.strip() == "":
        sync_hint = None

    include_raw = section.get("include")
    include = (
        [str(glob) for glob in include_raw if isinstance(glob, str) and glob.strip()]
        if isinstance(include_raw, list) and include_raw
        else DEFAULT_INCLUDE
    )

    violations: list[dict] = []
    for path in collect_test_files(workspace, include):
        violations.extend(scan_file(path, workspace, forbidden, sync_hint))

    if args.json:
        print(json.dumps({"violations": violations}, indent=2))
    else:
        for violation in violations:
            print(f"{violation['file']}:{violation['line']}: {violation['message']}")
    return 1 if violations else 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))