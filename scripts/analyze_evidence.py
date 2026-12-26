#!/usr/bin/env python3
"""Static code metrics and Pi session telemetry analyzer for x-space benchmark runs."""

from __future__ import annotations

import json
import os
import re
import sys
from datetime import datetime
from pathlib import Path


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


def analyze_code(workspace: Path) -> dict:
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
    }


TIME_BUCKET_KEYS = (
    "llmSeconds",
    "testVerifySeconds",
    "buildCheckSeconds",
    "subagentSeconds",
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
    prev_dt = None
    prev_label = ""
    gaps: list[dict] = []
    time_breakdown = empty_time_breakdown()
    test_runs = empty_test_runs()
    boundary_flags = empty_boundary_flags()
    call_buckets: dict[str, str] = {}
    last_assistant_bucket = "otherToolSeconds"

    for raw in session_file.read_text(encoding="utf-8", errors="replace").splitlines():
        raw = raw.strip()
        if not raw:
            continue
        try:
            entry = json.loads(raw)
        except json.JSONDecodeError:
            continue

        ts = entry.get("timestamp")
        etype = entry.get("type")
        msg = entry.get("message") or {} if etype == "message" else {}
        role = msg.get("role") if etype == "message" else etype
        label = str(role or "event")
        if role == "assistant":
            names = [
                str(p.get("name") or "")
                for p in (msg.get("content") or [])
                if isinstance(p, dict) and p.get("type") == "toolCall"
            ]
            if names:
                label = f"assistant({','.join(names)})"
        elif role == "toolResult" and msg.get("toolName"):
            label = f"toolResult({msg.get('toolName')})"

        if ts:
            if first_ts is None:
                first_ts = ts
            last_ts = ts
            try:
                dt = datetime.fromisoformat(ts.replace("Z", "+00:00"))
                if prev_dt is not None:
                    delta = max(0.0, (dt - prev_dt).total_seconds())
                    if delta >= 30.0:
                        gaps.append({"seconds": round(delta, 1), "from": prev_label, "to": label})
                    if role == "assistant":
                        time_breakdown["llmSeconds"] += delta
                    elif role == "toolResult":
                        tc_id = msg.get("toolCallId")
                        bucket = (
                            call_buckets.get(tc_id, last_assistant_bucket)
                            if isinstance(tc_id, str)
                            else last_assistant_bucket
                        )
                        time_breakdown[bucket] += delta
                prev_dt = dt
                prev_label = label
            except ValueError:
                pass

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
        elif role == "toolResult":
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
    for rt in role_totals.values():
        rt["timeBreakdown"] = finalize_time_breakdown(rt["timeBreakdown"])

    return {"milestones": per_milestone, "totals": totals, "roleTotals": role_totals}


def main() -> int:
    if len(sys.argv) != 4:
        print("Usage: analyze_evidence.py <workspace> <sessions_dir> <eval_out>", file=sys.stderr)
        return 2

    workspace = Path(sys.argv[1])
    sessions_dir = Path(sys.argv[2])
    eval_out = Path(sys.argv[3])
    eval_out.mkdir(parents=True, exist_ok=True)

    code_metrics = analyze_code(workspace)
    telemetry = analyze_sessions(sessions_dir)

    (eval_out / "code-metrics.json").write_text(json.dumps(code_metrics, indent=2) + "\n")
    (eval_out / "telemetry.json").write_text(json.dumps(telemetry, indent=2) + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
