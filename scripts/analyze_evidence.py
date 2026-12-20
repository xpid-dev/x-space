#!/usr/bin/env python3
"""Static code metrics and Pi session telemetry analyzer for x-space benchmark runs."""

from __future__ import annotations

import json
import os
import re
import sys
from datetime import datetime
from pathlib import Path


FORBIDDEN_ENGINE_PATTERNS = [
    (r"from\s+['\"]svelte(?:/[^'\"]*)?['\"]", "svelte import in engine"),
    (r"from\s+['\"]\$app(?:/[^'\"]*)?['\"]", "$app import in engine"),
    (r"\b(?:window|document|localStorage)\b", "browser global in engine"),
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
                    for pat, label in FORBIDDEN_ENGINE_PATTERNS:
                        for match in re.finditer(pat, code_only):
                            line_no = code_only.count("\n", 0, match.start()) + 1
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
                    delta = round((dt - prev_dt).total_seconds(), 1)
                    if delta >= 30.0:
                        gaps.append({"seconds": delta, "from": prev_label, "to": label})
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
            for part in msg.get("content") or []:
                if not isinstance(part, dict):
                    continue
                if part.get("type") == "toolCall":
                    name = str(part.get("name") or "unknown")
                    tool_calls[name] = tool_calls.get(name, 0) + 1
                    if "svelte" in name.lower():
                        svelte_mcp_calls += 1
                    args_str = json.dumps(part.get("arguments") or {})
                    if "impeccable" in args_str.lower():
                        impeccable_calls += 1
        elif role == "toolResult":
            if msg.get("isError"):
                tool_errors += 1
            content = json.dumps(msg.get("content") or "")
            if "Loop guard:" in content:
                loop_guard_blocks += 1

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

            role = infer_role(key)
            rt = role_totals.setdefault(
                role,
                {
                    "sessions": 0,
                    "turns": 0,
                    "toolCalls": 0,
                    "tokens": {"input": 0, "output": 0, "cacheRead": 0},
                },
            )
            rt["sessions"] += 1
            rt["turns"] += stats["assistantTurns"]
            rt["toolCalls"] += stats["totalToolCalls"]
            for tfield in ("input", "output", "cacheRead"):
                rt["tokens"][tfield] += stats["tokens"][tfield]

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
