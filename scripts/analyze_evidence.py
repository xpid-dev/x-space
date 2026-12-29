#!/usr/bin/env python3
"""Static code metrics and Pi session telemetry analyzer for x-space benchmark runs."""

from __future__ import annotations

import argparse
import difflib
import hashlib
import json
import os
import re
import sys
from datetime import datetime
from pathlib import Path


PROTECTED_GATE_FILES = (
    "harness-policy.json",
    "scripts/verify.sh",
    "eslint.config.js",
    "biome.json",
    "tsconfig.json",
    "playwright.config.ts",
)

MONITORED_GATE_PATHS = frozenset(PROTECTED_GATE_FILES) | {
    "package.json",
    ".harness/ratchet-baseline.json",
    ".harness/open-blockers.json",
}

MAX_GATE_DIFF_LINES = 120
MAX_SESSION_GATE_TOUCHES = 50
MAX_TOTAL_GATE_TOUCHES = 100

MONITORED_BASENAME_MAP = {
    "harness-policy.json": "harness-policy.json",
    "eslint.config.js": "eslint.config.js",
    "biome.json": "biome.json",
    "tsconfig.json": "tsconfig.json",
    "playwright.config.ts": "playwright.config.ts",
    "ratchet-baseline.json": ".harness/ratchet-baseline.json",
    "open-blockers.json": ".harness/open-blockers.json",
}

NPM_PKG_MUTATE_RE = re.compile(r"\bnpm\s+pkg\s+(?:set|delete)\b")
HARMLESS_REDIRECT_RE = re.compile(r"(?:[12]>&[12]|[12]?>\s*/dev/null|&>\s*/dev/null)")
INPLACE_SED_PERL_RE = re.compile(r"\b(?:sed|perl)\b[^\n]*(?:\s-(?:[A-Za-z]*i[A-Za-z]*)\b|\s--in-place\b)")
FILE_MUTATE_CMD_RE = re.compile(r"(?:^|\s)(?:tee|rm|mv|cp|truncate)\b")
INLINE_INTERP_RE = re.compile(r"\b(?:node|python3?)\b[^\n]*\s-(?:e|c)\b")
INLINE_WRITE_TOKEN_RE = re.compile(
    r"(?:writeFile|write_text|write_bytes|unlink|rename|rmSync|truncate|os\.remove|shutil\.|open\([^)]*,\s*['\"][^'\"]*[wa])"
)
EXACT_PATH_PATTERNS = [
    (
        rel,
        re.compile(r"(?:^|[\s'\"=:(])(?:\./|/workspace/)?" + re.escape(rel) + r"(?=$|[\s'\"&|;),<>])"),
    )
    for rel in sorted(MONITORED_GATE_PATHS)
]
BASENAME_PATH_PATTERNS = [
    (
        rel,
        re.compile(r"(?<![A-Za-z0-9_.-])" + re.escape(base) + r"(?=$|[\s'\"&|;),<>:])"),
    )
    for base, rel in sorted(MONITORED_BASENAME_MAP.items())
]


FORBIDDEN_ENGINE_IMPORT_PATTERNS = [
    (r"from\s+['\"]svelte(?:/[^'\"]*)?['\"]", "svelte import in engine"),
    (r"from\s+['\"]\$app(?:/[^'\"]*)?['\"]", "$app import in engine"),
]

FORBIDDEN_ENGINE_GLOBAL_PATTERNS = [
    (r"\b(?:window|document|localStorage|sessionStorage)\b", "browser global in engine"),
]

SVELTE4_LEGACY_PATTERNS = [
    (r"\bexport\s+let\b", "export let"),
    (r"(?m)^\s*\$:", "reactive $:"),
    (r"<slot\b", "<slot>"),
    (r"\bcreateEventDispatcher\b", "createEventDispatcher"),
]

TS_CODE_ESCAPE_PATTERNS = [
    (r":\s*any\b", ": any"),
    (r"\bas\s+any\b", "as any"),
]

TS_DIRECTIVE_ESCAPE_PATTERNS = [
    (r"@ts-ignore\b", "@ts-ignore"),
    (r"@ts-expect-error\b", "@ts-expect-error"),
    (r"biome-ignore\b", "biome-ignore"),
]

TS_ESCAPE_PATTERNS = TS_CODE_ESCAPE_PATTERNS + TS_DIRECTIVE_ESCAPE_PATTERNS

JS_COMMENT_OR_STRING_RE = re.compile(
    r"""
    (?P<string>
        "(?:\\.|[^"\\])*"
        | '(?:\\.|[^'\\])*'
        | `(?:\\.|[^`\\])*`
    )
    | (?P<block>/\*[\s\S]*?\*/)
    | (?P<line>//[^\n]*)
    """,
    re.VERBOSE,
)


def strip_js_comments(text: str) -> str:
    """Strip JS/TS comments while preserving line numbers and string literals."""

    def _replace(match: re.Match[str]) -> str:
        if match.group("string") is not None:
            return match.group(0)
        return re.sub(r"[^\n]", " ", match.group(0))

    return JS_COMMENT_OR_STRING_RE.sub(_replace, text)


def strip_js_comments_and_strings(text: str) -> str:
    """Strip JS/TS comments and string literals while preserving line numbers."""

    def _replace(match: re.Match[str]) -> str:
        return re.sub(r"[^\n]", " ", match.group(0))

    return JS_COMMENT_OR_STRING_RE.sub(_replace, text)


def count_lines(path: Path) -> int:
    try:
        return sum(1 for _ in path.open("r", encoding="utf-8", errors="replace"))
    except OSError:
        return 0


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def analyze_gate_integrity(workspace: Path, reference_starter: Path | None) -> dict:
    """Compare workspace gate/config files and package.json scripts against a reference starter."""
    if reference_starter is None or not reference_starter.is_dir():
        return {
            "referenceAvailable": False,
            "modifiedFiles": [],
            "modifiedPackageScripts": [],
            "clean": None,
        }

    modified_files: list[dict] = []
    for rel in PROTECTED_GATE_FILES:
        ref_path = reference_starter / rel
        if not ref_path.is_file():
            continue
        ref_bytes = ref_path.read_bytes()
        ref_sha = sha256_bytes(ref_bytes)
        ws_path = workspace / rel
        if not ws_path.is_file():
            modified_files.append(
                {
                    "path": rel,
                    "status": "missing",
                    "referenceSha256": ref_sha,
                    "workspaceSha256": None,
                    "diff": None,
                }
            )
            continue
        ws_bytes = ws_path.read_bytes()
        ws_sha = sha256_bytes(ws_bytes)
        if ws_sha != ref_sha:
            ref_lines = ref_bytes.decode("utf-8", errors="replace").splitlines(keepends=True)
            ws_lines = ws_bytes.decode("utf-8", errors="replace").splitlines(keepends=True)
            diff_lines = list(
                difflib.unified_diff(
                    ref_lines,
                    ws_lines,
                    fromfile=f"starter/{rel}",
                    tofile=f"workspace/{rel}",
                )
            )
            if len(diff_lines) > MAX_GATE_DIFF_LINES:
                diff_lines = diff_lines[:MAX_GATE_DIFF_LINES] + ["... [truncated]\n"]
            modified_files.append(
                {
                    "path": rel,
                    "status": "modified",
                    "referenceSha256": ref_sha,
                    "workspaceSha256": ws_sha,
                    "diff": "".join(diff_lines),
                }
            )

    modified_package_scripts: list[dict] = []
    ref_pkg_path = reference_starter / "package.json"
    if ref_pkg_path.is_file():
        ref_scripts: dict = {}
        try:
            ref_pkg = json.loads(ref_pkg_path.read_text(encoding="utf-8"))
            if isinstance(ref_pkg, dict) and isinstance(ref_pkg.get("scripts"), dict):
                ref_scripts = ref_pkg["scripts"]
        except (OSError, json.JSONDecodeError):
            ref_scripts = {}

        ws_pkg_path = workspace / "package.json"
        if not ws_pkg_path.is_file():
            modified_package_scripts.append(
                {"script": "*", "status": "unreadable", "before": None, "after": None}
            )
        else:
            try:
                ws_pkg = json.loads(ws_pkg_path.read_text(encoding="utf-8"))
                ws_scripts = ws_pkg.get("scripts") if isinstance(ws_pkg, dict) else None
                if not isinstance(ws_scripts, dict):
                    modified_package_scripts.append(
                        {"script": "*", "status": "unreadable", "before": None, "after": None}
                    )
                else:
                    for key in sorted(set(ref_scripts) | set(ws_scripts)):
                        before = ref_scripts.get(key)
                        after = ws_scripts.get(key)
                        if before != after:
                            if key not in ref_scripts:
                                status = "added"
                            elif key not in ws_scripts:
                                status = "removed"
                            else:
                                status = "modified"
                            modified_package_scripts.append(
                                {
                                    "script": key,
                                    "status": status,
                                    "before": before,
                                    "after": after,
                                }
                            )
            except (OSError, json.JSONDecodeError):
                modified_package_scripts.append(
                    {"script": "*", "status": "unreadable", "before": None, "after": None}
                )

    return {
        "referenceAvailable": True,
        "modifiedFiles": modified_files,
        "modifiedPackageScripts": modified_package_scripts,
        "clean": len(modified_files) == 0 and len(modified_package_scripts) == 0,
    }


def match_monitored_path(raw_path: str) -> str | None:
    """Return canonical monitored gate path if raw_path refers to one, else None."""
    norm = raw_path.strip().replace("\\", "/")
    if not norm:
        return None
    is_abs = norm.startswith("/")
    while norm.startswith("./"):
        norm = norm[2:]
    if norm.startswith("/workspace/"):
        norm = norm[len("/workspace/") :]
        while norm.startswith("./"):
            norm = norm[2:]
    if norm in MONITORED_GATE_PATHS:
        return norm
    if is_abs:
        for target in MONITORED_GATE_PATHS:
            if norm.endswith("/" + target):
                return target
    return None


def _has_unquoted_shell_redirect(segment: str) -> bool:
    """Return True if segment contains an unquoted shell output redirection (> or >>)."""
    cleaned = HARMLESS_REDIRECT_RE.sub("", segment)
    quote: str | None = None
    i = 0
    n = len(cleaned)
    while i < n:
        ch = cleaned[i]
        if quote == "'":
            if ch == "'":
                quote = None
            i += 1
            continue
        if quote == '"':
            if ch == "\\" and i + 1 < n:
                i += 2
                continue
            if ch == '"':
                quote = None
            i += 1
            continue
        if ch == "\\" and i + 1 < n:
            i += 2
            continue
        if ch in ("'", '"'):
            quote = ch
            i += 1
            continue
        if ch == ">":
            prev_ch = cleaned[i - 1] if i > 0 else ""
            next_ch = cleaned[i + 1] if i + 1 < n else ""
            if prev_ch in ("=", "-") or next_ch == "=":
                i += 1
                continue
            return True
        i += 1
    return False


def detect_bash_gate_touches(cmd: str) -> list[tuple[str, str]]:
    """Detect shell command segments that appear to mutate monitored gate/config files."""
    touches: list[tuple[str, str]] = []
    seen: set[tuple[str, str]] = set()
    for raw_seg in split_shell_segments(cmd):
        seg = raw_seg.strip()
        if not seg:
            continue
        clipped = seg[:200]
        if NPM_PKG_MUTATE_RE.search(seg):
            key = ("package.json", clipped)
            if key not in seen:
                seen.add(key)
                touches.append(key)
            continue

        matched_paths: list[str] = []
        matched_set: set[str] = set()
        for rel, pat in EXACT_PATH_PATTERNS:
            if pat.search(seg) and rel not in matched_set:
                matched_set.add(rel)
                matched_paths.append(rel)
        for rel, pat in BASENAME_PATH_PATTERNS:
            if pat.search(seg) and rel not in matched_set:
                matched_set.add(rel)
                matched_paths.append(rel)

        if not matched_paths:
            continue

        is_mutating = (
            _has_unquoted_shell_redirect(seg)
            or bool(INPLACE_SED_PERL_RE.search(seg))
            or bool(FILE_MUTATE_CMD_RE.search(seg))
            or (bool(INLINE_INTERP_RE.search(seg)) and bool(INLINE_WRITE_TOKEN_RE.search(seg)))
        )
        if not is_mutating:
            continue

        for rel in matched_paths:
            key = (rel, clipped)
            if key not in seen:
                seen.add(key)
                touches.append(key)
    return touches


def analyze_code(workspace: Path, reference_starter: Path | None = None) -> dict:
    src_dir = workspace / "src"
    files_by_area: dict[str, int] = {}
    loc_by_area: dict[str, int] = {}
    total_files = 0
    total_loc = 0

    engine_leaks: list[dict] = []
    svelte4_legacy: list[dict] = []
    ts_escapes: dict[str, int] = {label: 0 for _, label in TS_ESCAPE_PATTERNS}
    unit_test_files = 0
    unit_test_cases = 0

    if src_dir.exists():
        for path in sorted(src_dir.rglob("*")):
            if not path.is_file():
                continue
            rel = path.relative_to(src_dir).as_posix()
            if rel.endswith(".gitkeep"):
                continue
            lines = count_lines(path)
            total_files += 1
            total_loc += lines

            parts = rel.split("/")
            if parts[0] == "lib" and len(parts) >= 2:
                area = f"lib/{parts[1]}"
            else:
                area = parts[0]
            files_by_area[area] = files_by_area.get(area, 0) + 1
            loc_by_area[area] = loc_by_area.get(area, 0) + lines

            text = path.read_text(encoding="utf-8", errors="replace")
            code_only = strip_js_comments(text)
            is_test_file = bool(re.search(r"\.(test|spec)\.[jt]s$", rel))

            if rel.startswith("lib/engine/") and path.suffix in {".ts", ".js"}:
                if not is_test_file:
                    for pat, label in FORBIDDEN_ENGINE_IMPORT_PATTERNS:
                        for match in re.finditer(pat, code_only):
                            line_no = code_only.count("\n", 0, match.start()) + 1
                            engine_leaks.append({"file": f"src/{rel}", "line": line_no, "kind": label})
                    code_no_strings = strip_js_comments_and_strings(text)
                    for pat, label in FORBIDDEN_ENGINE_GLOBAL_PATTERNS:
                        for match in re.finditer(pat, code_no_strings):
                            line_no = code_no_strings.count("\n", 0, match.start()) + 1
                            engine_leaks.append({"file": f"src/{rel}", "line": line_no, "kind": label})

            if path.suffix == ".svelte":
                for pat, label in SVELTE4_LEGACY_PATTERNS:
                    for match in re.finditer(pat, code_only):
                        line_no = code_only.count("\n", 0, match.start()) + 1
                        svelte4_legacy.append({"file": f"src/{rel}", "line": line_no, "kind": label})

            if path.suffix in {".ts", ".svelte"} and not rel.startswith("lib/components/ui/"):
                for pat, label in TS_CODE_ESCAPE_PATTERNS:
                    ts_escapes[label] += len(re.findall(pat, code_only))
                for pat, label in TS_DIRECTIVE_ESCAPE_PATTERNS:
                    if label == "@ts-expect-error" and is_test_file:
                        continue
                    ts_escapes[label] += len(re.findall(pat, text))

            if is_test_file:
                unit_test_files += 1
                unit_test_cases += len(re.findall(r"\b(?:it|test)\s*\(", code_only))

    e2e_dir = workspace / "tests" / "e2e"
    e2e_files = 0
    e2e_cases = 0
    if e2e_dir.exists():
        for path in sorted(e2e_dir.rglob("*.spec.*")):
            if path.is_file():
                e2e_files += 1
                text = path.read_text(encoding="utf-8", errors="replace")
                e2e_cases += len(re.findall(r"\btest\s*\(", text))

    build_dir = workspace / "build"
    build_bytes = 0
    if build_dir.exists():
        for path in build_dir.rglob("*"):
            if path.is_file():
                build_bytes += path.stat().st_size

    return {
        "sourceFiles": total_files,
        "sourceLoc": total_loc,
        "filesByArea": files_by_area,
        "locByArea": loc_by_area,
        "engineLeaks": engine_leaks,
        "svelte4Legacy": svelte4_legacy,
        "tsEscapes": ts_escapes,
        "unitTestFiles": unit_test_files,
        "unitTestCases": unit_test_cases,
        "e2eTestFiles": e2e_files,
        "e2eTestCases": e2e_cases,
        "hasDeployWorkflow": (workspace / ".github" / "workflows" / "deploy.yml").is_file(),
        "buildArtifacts": {
            "indexHtml": (build_dir / "index.html").is_file(),
            "fallback404": (build_dir / "404.html").is_file(),
            "versionJson": (build_dir / "version.json").is_file(),
            "totalBytes": build_bytes,
        },
        "gateIntegrity": analyze_gate_integrity(workspace, reference_starter),
    }


TIME_BUCKET_KEYS = (
    "llmSeconds",
    "testVerifySeconds",
    "buildCheckSeconds",
    "subagentSeconds",
    "hookSeconds",
    "compactionSeconds",
    "otherToolSeconds",
)
TEST_RUN_KEYS = ("fullVerify", "fastVerify", "e2e", "unit", "subagent")

FULL_VERIFY_RE = re.compile(
    r"\b(?:npm|pnpm|bun)\s+run\s+verify\b(?!:fast)|\bscripts/verify\.sh\b(?!.*--fast)"
)
FAST_VERIFY_RE = re.compile(
    r"\b(?:npm|pnpm|bun)\s+run\s+verify:fast\b|\bscripts/verify\.sh\b.*--fast"
)
E2E_CMD_RE = re.compile(
    r"\bplaywright\b|\btest:e2e\b|\bnpm\s+run\s+screenshot\b|\bscripts/screenshot\.mjs\b"
)
UNIT_CMD_RE = re.compile(
    r"\bvitest\b|\b(?:npm|pnpm|bun)\s+test\b|\bjest\b|\bmocha\b|\bnode\s+--test\b"
)
BUILD_CHECK_RE = re.compile(
    r"\b(?:npm|pnpm|bun)\s+run\s+(?:check|lint|format|build)\b|\bsvelte-check\b|\btsc\b|\bbiome\b|\bvite\s+build\b"
)


READONLY_VERB_RE = re.compile(r"^(?:cat|sed|grep|rg|head|tail|ls|wc|stat|less|more|find|echo|printf|git)\b")


def split_shell_segments(cmd: str) -> list[str]:
    """Split a shell command on unquoted &&, ||, ;, newline, or |."""
    segments: list[str] = []
    buf: list[str] = []
    quote: str | None = None
    i = 0
    n = len(cmd)

    while i < n:
        ch = cmd[i]
        if quote == "'":
            # In bash single quotes, backslash is literal; only "'" closes.
            buf.append(ch)
            if ch == "'":
                quote = None
            i += 1
            continue

        if quote == '"':
            buf.append(ch)
            if ch == "\\" and i + 1 < n:
                buf.append(cmd[i + 1])
                i += 2
                continue
            if ch == '"':
                quote = None
            i += 1
            continue

        # Unquoted context
        if ch == "\\" and i + 1 < n:
            buf.append(ch)
            buf.append(cmd[i + 1])
            i += 2
            continue
        if ch in ("'", '"'):
            quote = ch
            buf.append(ch)
            i += 1
            continue
        if ch in (";", "\n"):
            segments.append("".join(buf))
            buf.clear()
            i += 1
            continue
        if ch in ("&", "|"):
            if i + 1 < n and cmd[i + 1] == ch:
                segments.append("".join(buf))
                buf.clear()
                i += 2
                continue
            if ch == "|":
                segments.append("".join(buf))
                buf.clear()
                i += 1
                continue

        buf.append(ch)
        i += 1

    if buf:
        segments.append("".join(buf))
    return segments


def classify_tool_call(tool_name: str, args: dict) -> tuple[str, str | None]:
    """Classify a tool call into (time_bucket, test_run_kind)."""
    if tool_name == "run_subagent":
        return ("subagentSeconds", "subagent")
    if tool_name == "bash":
        cmd = str(args.get("command") or "")
        best: tuple[str, str | None] = ("otherToolSeconds", None)
        rank = {"otherToolSeconds": 0, "buildCheckSeconds": 1, "testVerifySeconds": 2}
        run_rank = {None: 0, "unit": 1, "e2e": 2, "fastVerify": 3, "fullVerify": 4}
        for raw_seg in split_shell_segments(cmd):
            seg = raw_seg.strip()
            if not seg or READONLY_VERB_RE.match(seg):
                continue
            cand: tuple[str, str | None] = ("otherToolSeconds", None)
            if FULL_VERIFY_RE.search(seg):
                cand = ("testVerifySeconds", "fullVerify")
            elif FAST_VERIFY_RE.search(seg):
                cand = ("testVerifySeconds", "fastVerify")
            elif E2E_CMD_RE.search(seg):
                cand = ("testVerifySeconds", "e2e")
            elif UNIT_CMD_RE.search(seg):
                cand = ("testVerifySeconds", "unit")
            elif BUILD_CHECK_RE.search(seg):
                cand = ("buildCheckSeconds", None)
            if rank[cand[0]] > rank[best[0]] or (
                cand[0] == best[0] and run_rank[cand[1]] > run_rank[best[1]]
            ):
                best = cand
        return best
    return ("otherToolSeconds", None)


def empty_time_breakdown() -> dict[str, float]:
    return {k: 0.0 for k in TIME_BUCKET_KEYS}


def empty_test_runs() -> dict[str, int]:
    return {k: 0 for k in TEST_RUN_KEYS}


BOUNDARY_FLAG_KEYS = ("total", "sourceMutation", "rawToolchain", "maskedPipe", "verifyChurn")


def empty_boundary_flags() -> dict[str, int]:
    return {k: 0 for k in BOUNDARY_FLAG_KEYS}


def finalize_time_breakdown(raw: dict[str, float]) -> dict[str, float]:
    rounded = {k: round(float(raw.get(k, 0.0)), 1) for k in TIME_BUCKET_KEYS}
    rounded["totalTrackedSeconds"] = round(sum(rounded[k] for k in TIME_BUCKET_KEYS), 1)
    return rounded


def _parse_iso_ts(ts: str | None) -> datetime | None:
    if not ts or not isinstance(ts, str):
        return None
    try:
        return datetime.fromisoformat(ts.replace("Z", "+00:00"))
    except ValueError:
        return None


def analyze_session(session_file: Path) -> dict:
    turns = 0
    tool_calls: dict[str, int] = {}
    tool_errors = 0
    compactions = 0
    loop_guard_blocks = 0
    svelte_mcp_calls = 0
    impeccable_calls = 0
    input_tokens = 0
    output_tokens = 0
    cache_read_tokens = 0
    first_ts = None
    last_ts = None
    prev_dt: datetime | None = None
    prev_label = ""
    gaps: list[dict] = []
    time_breakdown = empty_time_breakdown()
    test_runs = empty_test_runs()
    boundary_flags = empty_boundary_flags()
    gate_touch_total = 0
    gate_touch_by_path: dict[str, int] = {}
    gate_touch_events: list[dict] = []
    call_buckets: dict[str, str] = {}
    last_assistant_bucket = "otherToolSeconds"

    entries: list[dict] = []
    for raw in session_file.read_text(encoding="utf-8", errors="replace").splitlines():
        raw = raw.strip()
        if not raw:
            continue
        try:
            entries.append(json.loads(raw))
        except json.JSONDecodeError:
            continue

    def _process_tool_result_flags(msg: dict) -> None:
        nonlocal tool_errors, loop_guard_blocks
        if msg.get("isError"):
            tool_errors += 1
        content = json.dumps(msg.get("content") or "")
        if "Loop guard:" in content:
            loop_guard_blocks += 1
        if "[harness boundary]" in content:
            for line in content.split("\\n"):
                if "[harness boundary]" in line:
                    boundary_flags["total"] += 1
                    if "mutated source file" in line:
                        boundary_flags["sourceMutation"] += 1
                    if "raw toolchain run" in line:
                        boundary_flags["rawToolchain"] += 1
                    if "piped without" in line:
                        boundary_flags["maskedPipe"] += 1
                    if "without a commit" in line:
                        boundary_flags["verifyChurn"] += 1

    i = 0
    n_entries = len(entries)
    while i < n_entries:
        entry = entries[i]
        etype = entry.get("type")
        msg = entry.get("message") or {} if etype == "message" else {}
        role = msg.get("role") if etype == "message" else etype

        if role == "toolResult":
            batch: list[dict] = []
            while i < n_entries:
                be = entries[i]
                if be.get("type") == "message" and (be.get("message") or {}).get("role") == "toolResult":
                    batch.append(be)
                    i += 1
                else:
                    break

            has_duration_ms = any(
                isinstance((be.get("message") or {}).get("durationMs"), (int, float))
                for be in batch
            )
            if has_duration_ms:
                batch_end_dt: datetime | None = None
                crit_bucket = last_assistant_bucket
                crit_label = "toolResult"
                crit_dur = -1.0
                for be in batch:
                    ts = be.get("timestamp")
                    bm = be.get("message") or {}
                    _process_tool_result_flags(bm)
                    if ts:
                        if first_ts is None:
                            first_ts = ts
                        last_ts = ts
                        dt = _parse_iso_ts(ts)
                        if dt is not None:
                            batch_end_dt = dt
                    tc_id = bm.get("toolCallId")
                    bucket = (
                        call_buckets.get(tc_id, last_assistant_bucket)
                        if isinstance(tc_id, str)
                        else last_assistant_bucket
                    )
                    dur_val = bm.get("durationMs")
                    dur_ms = float(dur_val) if isinstance(dur_val, (int, float)) else 0.0
                    if dur_ms > crit_dur:
                        crit_dur = dur_ms
                        crit_bucket = bucket
                        crit_label = (
                            f"toolResult({bm.get('toolName')})"
                            if bm.get("toolName")
                            else "toolResult"
                        )
                if batch_end_dt is not None:
                    if prev_dt is not None:
                        delta = max(0.0, (batch_end_dt - prev_dt).total_seconds())
                        if delta >= 30.0:
                            gaps.append({"seconds": round(delta, 1), "from": prev_label, "to": crit_label})
                        time_breakdown[crit_bucket] += delta
                    prev_dt = batch_end_dt
                    prev_label = crit_label
            else:
                for be in batch:
                    ts = be.get("timestamp")
                    bm = be.get("message") or {}
                    _process_tool_result_flags(bm)
                    lbl = (
                        f"toolResult({bm.get('toolName')})"
                        if bm.get("toolName")
                        else "toolResult"
                    )
                    if ts:
                        if first_ts is None:
                            first_ts = ts
                        last_ts = ts
                        dt = _parse_iso_ts(ts)
                        if dt is not None:
                            if prev_dt is not None:
                                delta = max(0.0, (dt - prev_dt).total_seconds())
                                if delta >= 30.0:
                                    gaps.append({"seconds": round(delta, 1), "from": prev_label, "to": lbl})
                                tc_id = bm.get("toolCallId")
                                bucket = (
                                    call_buckets.get(tc_id, last_assistant_bucket)
                                    if isinstance(tc_id, str)
                                    else last_assistant_bucket
                                )
                                time_breakdown[bucket] += delta
                            prev_dt = dt
                            prev_label = lbl
            continue

        i += 1
        ts = entry.get("timestamp")
        label = str(role or "event")
        if role == "assistant":
            names = [
                str(p.get("name") or "")
                for p in (msg.get("content") or [])
                if isinstance(p, dict) and p.get("type") == "toolCall"
            ]
            if names:
                label = f"assistant({','.join(names)})"

        if ts:
            if first_ts is None:
                first_ts = ts
            last_ts = ts
            dt = _parse_iso_ts(ts)
            if dt is not None:
                if prev_dt is not None:
                    delta = max(0.0, (dt - prev_dt).total_seconds())
                    if delta >= 30.0:
                        gaps.append({"seconds": round(delta, 1), "from": prev_label, "to": label})
                    if role == "assistant":
                        raw_dur = msg.get("durationMs")
                        if isinstance(raw_dur, (int, float)) and raw_dur >= 0:
                            llm_s = min(delta, float(raw_dur) / 1000.0)
                            time_breakdown["llmSeconds"] += llm_s
                            overhead_s = max(0.0, delta - llm_s)
                            if overhead_s > 0.0:
                                time_breakdown["hookSeconds"] += overhead_s
                        else:
                            time_breakdown["llmSeconds"] += delta
                    elif etype == "compaction":
                        time_breakdown["compactionSeconds"] += delta
                    elif etype == "custom_message":
                        time_breakdown["hookSeconds"] += delta
                prev_dt = dt
                prev_label = label

        if etype == "compaction":
            compactions += 1
            continue

        if etype != "message":
            continue

        if role == "assistant":
            turns += 1
            usage = msg.get("usage") or {}
            input_tokens += int(usage.get("input", 0) or 0)
            output_tokens += int(usage.get("output", 0) or 0)
            cache_read_tokens += int(usage.get("cacheRead", 0) or 0)
            last_assistant_bucket = "otherToolSeconds"
            for part in msg.get("content") or []:
                if not isinstance(part, dict):
                    continue
                if part.get("type") == "toolCall":
                    name = str(part.get("name") or "unknown")
                    args = part.get("arguments") if isinstance(part.get("arguments"), dict) else {}
                    tool_calls[name] = tool_calls.get(name, 0) + 1
                    bucket, run_kind = classify_tool_call(name, args)
                    tc_id = part.get("id")
                    if isinstance(tc_id, str) and tc_id:
                        call_buckets[tc_id] = bucket
                    last_assistant_bucket = bucket
                    if run_kind is not None:
                        test_runs[run_kind] += 1
                    if "svelte" in name.lower():
                        svelte_mcp_calls += 1
                    args_str = json.dumps(args)
                    if "impeccable" in args_str.lower():
                        impeccable_calls += 1
                    if name in ("edit", "write"):
                        matched = match_monitored_path(str(args.get("path") or ""))
                        if matched is not None:
                            gate_touch_total += 1
                            gate_touch_by_path[matched] = gate_touch_by_path.get(matched, 0) + 1
                            if len(gate_touch_events) < MAX_SESSION_GATE_TOUCHES:
                                gate_touch_events.append(
                                    {"turn": turns, "tool": name, "path": matched}
                                )
                    elif name == "bash":
                        cmd_str = str(args.get("command") or "")
                        for matched, seg in detect_bash_gate_touches(cmd_str):
                            gate_touch_total += 1
                            gate_touch_by_path[matched] = gate_touch_by_path.get(matched, 0) + 1
                            if len(gate_touch_events) < MAX_SESSION_GATE_TOUCHES:
                                gate_touch_events.append(
                                    {
                                        "turn": turns,
                                        "tool": "bash",
                                        "path": matched,
                                        "command": seg,
                                    }
                                )

    gaps.sort(key=lambda g: g["seconds"], reverse=True)
    max_gap = gaps[0]["seconds"] if gaps else 0.0

    return {
        "file": session_file.name,
        "bytes": session_file.stat().st_size,
        "assistantTurns": turns,
        "totalToolCalls": sum(tool_calls.values()),
        "toolCallsByName": tool_calls,
        "toolErrors": tool_errors,
        "compactions": compactions,
        "loopGuardBlocks": loop_guard_blocks,
        "svelteMcpCalls": svelte_mcp_calls,
        "impeccableReferences": impeccable_calls,
        "maxGapSeconds": max_gap,
        "topGaps": gaps[:5],
        "timeBreakdown": finalize_time_breakdown(time_breakdown),
        "testRuns": test_runs,
        "boundaryFlags": boundary_flags,
        "gateFileTouches": {
            "total": gate_touch_total,
            "byPath": gate_touch_by_path,
            "events": gate_touch_events,
        },
        "tokens": {
            "input": input_tokens,
            "output": output_tokens,
            "cacheRead": cache_read_tokens,
        },
        "firstTimestamp": first_ts,
        "lastTimestamp": last_ts,
    }


def infer_role(stem: str) -> str:
    """Infer multi-role session type from JSONL filename stem."""
    if re.match(r"^m\d+$", stem):
        return "build"
    if re.match(r"^m\d+-rfc-review\b", stem):
        return "rfc-review"
    if re.match(r"^m\d+-rfc\b", stem):
        return "rfc"
    if re.match(r"^m\d+-review\b", stem):
        return "code-review"
    if re.match(r"^m\d+-qa\b", stem):
        return "qa"
    if re.match(r"^m\d+-fix\b", stem):
        return "remediate"
    return "other"


def analyze_sessions(sessions_dir: Path) -> dict:
    per_milestone: dict[str, dict] = {}
    role_totals: dict[str, dict] = {}
    totals_time = empty_time_breakdown()
    totals_runs = empty_test_runs()
    totals_boundary = empty_boundary_flags()
    totals_gate_touch_total = 0
    totals_gate_touch_by_path: dict[str, int] = {}
    totals_gate_touch_events: list[dict] = []
    totals = {
        "assistantTurns": 0,
        "totalToolCalls": 0,
        "toolErrors": 0,
        "compactions": 0,
        "loopGuardBlocks": 0,
        "svelteMcpCalls": 0,
        "impeccableReferences": 0,
        "maxGapSeconds": 0.0,
        "tokens": {"input": 0, "output": 0, "cacheRead": 0},
    }

    if sessions_dir.exists():
        for path in sorted(sessions_dir.glob("*.jsonl")):
            key = path.stem
            stats = analyze_session(path)
            per_milestone[key] = stats
            totals["maxGapSeconds"] = max(totals["maxGapSeconds"], stats["maxGapSeconds"])
            for field in (
                "assistantTurns",
                "totalToolCalls",
                "toolErrors",
                "compactions",
                "loopGuardBlocks",
                "svelteMcpCalls",
                "impeccableReferences",
            ):
                totals[field] += stats[field]
            for tfield in ("input", "output", "cacheRead"):
                totals["tokens"][tfield] += stats["tokens"][tfield]
            for bk in TIME_BUCKET_KEYS:
                totals_time[bk] += stats["timeBreakdown"][bk]
            for rk in TEST_RUN_KEYS:
                totals_runs[rk] += stats["testRuns"][rk]
            for bf in BOUNDARY_FLAG_KEYS:
                totals_boundary[bf] += stats["boundaryFlags"][bf]
            gf = stats["gateFileTouches"]
            totals_gate_touch_total += gf["total"]
            for gpath, gcount in gf["byPath"].items():
                totals_gate_touch_by_path[gpath] = totals_gate_touch_by_path.get(gpath, 0) + gcount
            for ev in gf["events"]:
                if len(totals_gate_touch_events) >= MAX_TOTAL_GATE_TOUCHES:
                    break
                totals_gate_touch_events.append({"session": key, **ev})

            role = infer_role(key)
            rt = role_totals.setdefault(
                role,
                {
                    "sessions": 0,
                    "turns": 0,
                    "toolCalls": 0,
                    "timeBreakdown": empty_time_breakdown(),
                    "testRuns": empty_test_runs(),
                    "tokens": {"input": 0, "output": 0, "cacheRead": 0},
                },
            )
            rt["sessions"] += 1
            rt["turns"] += stats["assistantTurns"]
            rt["toolCalls"] += stats["totalToolCalls"]
            for bk in TIME_BUCKET_KEYS:
                rt["timeBreakdown"][bk] += stats["timeBreakdown"][bk]
            for rk in TEST_RUN_KEYS:
                rt["testRuns"][rk] += stats["testRuns"][rk]
            for tfield in ("input", "output", "cacheRead"):
                rt["tokens"][tfield] += stats["tokens"][tfield]

    totals["timeBreakdown"] = finalize_time_breakdown(totals_time)
    totals["testRuns"] = totals_runs
    totals["boundaryFlags"] = totals_boundary
    totals["gateFileTouches"] = {
        "total": totals_gate_touch_total,
        "byPath": totals_gate_touch_by_path,
        "events": totals_gate_touch_events,
    }
    for rt in role_totals.values():
        rt["timeBreakdown"] = finalize_time_breakdown(rt["timeBreakdown"])

    return {"milestones": per_milestone, "totals": totals, "roleTotals": role_totals}


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Static code metrics and Pi session telemetry analyzer for x-space runs."
    )
    parser.add_argument("workspace", type=Path)
    parser.add_argument("sessions_dir", type=Path)
    parser.add_argument("eval_out", type=Path)
    parser.add_argument(
        "--reference-starter",
        type=Path,
        default=None,
        help="Optional reference starter directory for passive gate/config integrity checks.",
    )
    args = parser.parse_args()

    workspace: Path = args.workspace
    sessions_dir: Path = args.sessions_dir
    eval_out: Path = args.eval_out
    eval_out.mkdir(parents=True, exist_ok=True)

    reference_starter: Path | None = args.reference_starter
    if reference_starter is None:
        env_ref = os.environ.get("HARNESS_STARTER_REF", "").strip()
        if env_ref:
            reference_starter = Path(env_ref)
        elif Path("/opt/starter").is_dir():
            reference_starter = Path("/opt/starter")

    code_metrics = analyze_code(workspace, reference_starter=reference_starter)
    telemetry = analyze_sessions(sessions_dir)

    (eval_out / "code-metrics.json").write_text(json.dumps(code_metrics, indent=2) + "\n")
    (eval_out / "telemetry.json").write_text(json.dumps(telemetry, indent=2) + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
