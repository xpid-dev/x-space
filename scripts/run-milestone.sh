#!/usr/bin/env bash
set -euo pipefail

WORKSPACE_DIR="${BENCH_WORKSPACE_DIR:-/workspace}"
SESSIONS_DIR="${BENCH_SESSIONS_DIR:-/sessions}"
MILESTONE_OUT="${BENCH_MILESTONE_OUT:-/milestone-out}"
MODELS_JSON="${BENCH_MODELS_JSON:-/run/models/models.json}"
OPT_DIR="${BENCH_OPT_DIR:-/opt}"

export PI_OFFLINE="${PI_OFFLINE:-1}"
export PLAYWRIGHT_BROWSERS_PATH="${PLAYWRIGHT_BROWSERS_PATH:-/ms-playwright}"
export IMPECCABLE_BIN="${IMPECCABLE_BIN:-/usr/local/bin/impeccable-engine}"
export HARNESS_SCRIPTS="${HARNESS_SCRIPTS:-${OPT_DIR}/bench-scripts}"
export PATH="${HARNESS_SCRIPTS}:/usr/local/bin:${PATH}"

RUN_TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/xspace-m${BENCH_MILESTONE}.XXXXXX")"
trap 'rm -rf "$RUN_TMP_DIR"' EXIT
export HOME="${RUN_TMP_DIR}/home"
export XDG_CONFIG_HOME="${HOME}/.config"
export XDG_CACHE_HOME="${HOME}/.cache"
PI_AGENT_DIR="${RUN_TMP_DIR}/pi-agent"
ROLES_LOG_FILE="${RUN_TMP_DIR}/roles-events.jsonl"
mkdir -p "$HOME" "$XDG_CONFIG_HOME" "$XDG_CACHE_HOME" "$PI_AGENT_DIR" "$MILESTONE_OUT" "$SESSIONS_DIR"

if [ -n "${BENCH_EXTRA_HOSTS:-}" ]; then
	printf "%s\n" "$BENCH_EXTRA_HOSTS" >> /etc/hosts 2>/dev/null || true
fi

cp -a "${OPT_DIR}/pi-config/." "${PI_AGENT_DIR}/"
rm -f "${PI_AGENT_DIR}/AGENTS.md"
cp "$MODELS_JSON" "${PI_AGENT_DIR}/models.json"

if [ -z "${IMPECCABLE_BROWSER:-}" ]; then
	CHROME_BIN="$(ls "${PLAYWRIGHT_BROWSERS_PATH}"/chromium-*/chrome-linux*/chrome 2>/dev/null | head -n 1 || true)"
	if [ -n "$CHROME_BIN" ]; then
		export IMPECCABLE_BROWSER="$CHROME_BIN"
	fi
fi

if [ ! -e "${WORKSPACE_DIR}/node_modules" ] && [ -d "${OPT_DIR}/starter-deps/node_modules" ]; then
	ln -s "${OPT_DIR}/starter-deps/node_modules" "${WORKSPACE_DIR}/node_modules"
fi

cd "$WORKSPACE_DIR"
BASE_COMMIT="$(git -C "$WORKSPACE_DIR" rev-parse HEAD 2>/dev/null || true)"
export HARNESS_BASE_COMMIT="$BASE_COMMIT"
export HARNESS_AGENT_DIR="$PI_AGENT_DIR"
export BENCH_PROVIDER BENCH_MODEL_ID BENCH_THINKING

SKIP_ROLES="${BENCH_SKIP_ROLES:-0}"
MILESTONE_PROMPT="${PI_AGENT_DIR}/prompts/m${BENCH_MILESTONE}.md"
DEFAULT_ROLE_TIMEOUT="${BENCH_ROLE_TIMEOUT:-10800}"
DEFAULT_IDLE_TIMEOUT="${BENCH_IDLE_TIMEOUT:-1800}"

rm -rf \
	"${WORKSPACE_DIR}/.harness/settle-flagged.json" \
	"${WORKSPACE_DIR}/.harness/role-*-flagged.json" \
	"${WORKSPACE_DIR}/.harness/boundary.log" \
	"${WORKSPACE_DIR}/.harness/garden.json" \
	"${WORKSPACE_DIR}/.harness/verification.log" \
	"${WORKSPACE_DIR}/.harness/completion-gates.log" \
	"${WORKSPACE_DIR}/.harness/test-determinism.log" \
	"${WORKSPACE_DIR}/.harness/arch-boundaries.log" \
	"${WORKSPACE_DIR}/.harness/rfc.md" \
	"${WORKSPACE_DIR}/.harness/rfc-review.md" \
	"${WORKSPACE_DIR}/.harness/review.json" \
	"${WORKSPACE_DIR}/.harness/qa-report.json" \
	"${WORKSPACE_DIR}/.harness/remediation-brief.md" \
	"${WORKSPACE_DIR}/.harness/qa-probe" \
	"${WORKSPACE_DIR}/.harness/qa-scratch" \
	"${WORKSPACE_DIR}/.harness/scratch" \
	"${WORKSPACE_DIR}/.harness/subagents"

if [ -f "${WORKSPACE_DIR}/harness-policy.json" ]; then
	node -e '
const fs = require("node:fs");
const policyPath = process.argv[1];
const raw = fs.readFileSync(policyPath, "utf8");
let parsed;
try { parsed = JSON.parse(raw); } catch (err) {
  console.error(`ERROR: invalid ${policyPath}: ${err.message}`);
  process.exit(2);
}
if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
  console.error(`ERROR: ${policyPath} must be a JSON object.`);
  process.exit(2);
}
if (parsed.schema_version !== undefined && parsed.schema_version !== 1) {
  console.error(`ERROR: unsupported harness-policy.json schema_version: ${parsed.schema_version} (supported: 1).`);
  process.exit(2);
}
' "${WORKSPACE_DIR}/harness-policy.json" || exit 2
fi

WF_EXPORTS="$(node -e '
const fs = require("node:fs");
const policyPath = process.argv[1];
let p = {};
if (fs.existsSync(policyPath)) {
  p = JSON.parse(fs.readFileSync(policyPath, "utf8"));
}
const wf = (p && typeof p.workflow === "object" && p.workflow) || null;
const enabled = (sec) => Boolean(wf && sec !== false && (sec === true || (sec && sec.enabled !== false)));
const rem = wf && wf.remediation;
const remEnabled = Boolean(rem && rem !== false && (rem === true || rem.enabled !== false));
const remMax = rem && typeof rem === "object" && Number.isFinite(rem.maxRounds) ? Math.max(0, Math.floor(rem.maxRounds)) : 1;
const timeoutOf = (sec, fallback) =>
  sec && typeof sec === "object" && Number.isFinite(sec.timeoutSeconds) && sec.timeoutSeconds > 0
    ? Math.floor(sec.timeoutSeconds)
    : fallback;
const idleOf = (sec, fallback) =>
  sec && typeof sec === "object" && Number.isFinite(sec.idleTimeoutSeconds) && sec.idleTimeoutSeconds >= 0
    ? Math.floor(sec.idleTimeoutSeconds)
    : fallback;
const orphanPatterns = Array.isArray(p?.completion?.orphanProcessPatterns)
  ? p.completion.orphanProcessPatterns.filter((x) => typeof x === "string" && x.trim() !== "")
  : ["vite preview"];
const hasProbe = Boolean(p && typeof p.runtimeProbe === "object" && p.runtimeProbe && p.runtimeProbe.serveCommand);
const continueRolesOnTimeout = Boolean(wf && wf.continueRolesOnTimeout !== false);
const forbidOf = (sec) =>
  sec && typeof sec === "object" && Array.isArray(sec.forbidCommandPatterns)
    ? sec.forbidCommandPatterns.filter((x) => typeof x === "string" && x.trim() !== "")
    : [];
const watchOf = (sec) =>
  sec && typeof sec === "object" && Array.isArray(sec.watch)
    ? sec.watch.filter((x) => typeof x === "string" && x.trim() !== "")
    : [];
const wfObj = {
  rfcReview: enabled(wf && wf.rfcReview),
  rfcTimeout: timeoutOf(wf && wf.rfcReview, 10800),
  rfcIdleTimeout: idleOf(wf && wf.rfcReview, 1800),
  codeReview: enabled(wf && wf.codeReview),
  codeReviewTimeout: timeoutOf(wf && wf.codeReview, 10800),
  codeReviewIdleTimeout: idleOf(wf && wf.codeReview, 1800),
  codeReviewForbidCommands: forbidOf(wf && wf.codeReview),
  qa: enabled(wf && wf.qa),
  qaTimeout: timeoutOf(wf && wf.qa, 10800),
  qaIdleTimeout: idleOf(wf && wf.qa, 1800),
  qaForbidCommands: forbidOf(wf && wf.qa),
  qaWatch: watchOf(wf && wf.qa),
  remediation: remEnabled && remMax > 0,
  remediationTimeout: timeoutOf(rem, 10800),
  remediationIdleTimeout: idleOf(rem, 1800),
  maxRounds: remMax,
  continueRolesOnTimeout,
  hasProbe,
  orphanPatterns
};
const sh = (v) => `\x27${String(v).replace(/\x27/g, "\x27\\\x27\x27")}\x27`;
const lines = {
  WF_JSON: JSON.stringify(wfObj),
  WF_RFC: wfObj.rfcReview,
  WF_RFC_TIMEOUT: wfObj.rfcTimeout,
  WF_RFC_IDLE: wfObj.rfcIdleTimeout,
  WF_REVIEW: wfObj.codeReview,
  WF_REVIEW_TIMEOUT: wfObj.codeReviewTimeout,
  WF_REVIEW_IDLE: wfObj.codeReviewIdleTimeout,
  WF_QA: wfObj.qa,
  WF_QA_TIMEOUT: wfObj.qaTimeout,
  WF_QA_IDLE: wfObj.qaIdleTimeout,
  WF_REM: wfObj.remediation,
  WF_REM_TIMEOUT: wfObj.remediationTimeout,
  WF_REM_IDLE: wfObj.remediationIdleTimeout,
  WF_MAX_ROUNDS: wfObj.maxRounds,
  WF_CONTINUE_ON_TIMEOUT: wfObj.continueRolesOnTimeout,
  WF_PROBE: wfObj.hasProbe,
  WF_REVIEW_FORBID_JSON: JSON.stringify(wfObj.codeReviewForbidCommands),
  WF_QA_FORBID_JSON: JSON.stringify(wfObj.qaForbidCommands),
  WF_QA_WATCH_JSON: JSON.stringify(wfObj.qaWatch),
};
console.log(Object.entries(lines).map(([k, v]) => `${k}=${sh(v)}`).join("\n"));
' "${WORKSPACE_DIR}/harness-policy.json")"
eval "$WF_EXPORTS"

if [ "$SKIP_ROLES" = "1" ]; then
	WF_RFC="false"
	WF_REVIEW="false"
	WF_QA="false"
	WF_REM="false"
fi

: > "$ROLES_LOG_FILE"

record_role() {
	local role="$1"
	local rc="$2"
	local session="$3"
	node -e '
const fs = require("node:fs");
fs.appendFileSync(process.argv[1], JSON.stringify({
  role: process.argv[2],
  exitCode: Number(process.argv[3]),
  session: process.argv[4]
}) + "\n");
' "$ROLES_LOG_FILE" "$role" "$rc" "$session"
}

cleanup_orphans() {
	local patterns
	patterns="$(node -e '
const o = JSON.parse(process.argv[1]);
const banned = new Set(["", ".", "node", "pi", "svelte-mcp", "bash", "sh"]);
for (const pat of o.orphanPatterns || []) {
  const t = String(pat).trim();
  if (!banned.has(t) && !/\b(?:pi|svelte-mcp)\b/.test(t)) console.log(t);
}
' "$WF_JSON" 2>/dev/null || true)"
	while IFS= read -r pat; do
		[ -n "$pat" ] || continue
		pkill -f "$pat" 2>/dev/null || true
	done <<< "$patterns"
}

run_guarded() {
	local hard_s="$1"
	local idle_s="$2"
	local session_file="$3"
	local log_file="$4"
	shift 4
	if [ -f "${OPT_DIR}/bench-scripts/run-with-watchdog.mjs" ]; then
		node "${OPT_DIR}/bench-scripts/run-with-watchdog.mjs" \
			--hard "$hard_s" \
			--idle "$idle_s" \
			--watch "$session_file" \
			--watch "$log_file" \
			-- "$@"
	else
		timeout "${hard_s}s" "$@"
	fi
}

guard_clean_tree() {
	local role="$1"
	local pre_dirty="${2:-}"
	local post_dirty
	post_dirty="$(git -C "$WORKSPACE_DIR" status --porcelain -- ':(exclude).harness' ':(exclude)node_modules' 2>/dev/null || true)"
	[ -n "$post_dirty" ] || return 0

	local diff_json
	diff_json="$(node -e '
const preLines = new Set(String(process.argv[1] || "").split("\n").filter(Boolean));
const postLines = String(process.argv[2] || "").split("\n").filter(Boolean);
const added = postLines.filter((line) => !preLines.has(line));
const trackedPaths = [];
for (const line of added) {
  const status = line.slice(0, 2);
  if (status === "??" || status === "!!") continue;
  let path = line.slice(3).trim();
  if (path.includes(" -> ")) path = path.split(" -> ").pop().trim();
  if (path.startsWith("\"") && path.endsWith("\"")) {
    try { path = JSON.parse(path); } catch {}
  }
  if (path) trackedPaths.push(path);
}
console.log(JSON.stringify({ added, trackedPaths }));
' "$pre_dirty" "$post_dirty")"

	local new_dirty
	new_dirty="$(node -e 'console.log(JSON.parse(process.argv[1]).added.join("\n"));' "$diff_json")"
	if [ -n "$new_dirty" ]; then
		{
			echo "=== Role boundary violation after '${role}' ==="
			echo "$new_dirty"
			echo ""
		} >> "${MILESTONE_OUT}/role-boundary-violation.txt"
		while IFS= read -r rel_path; do
			[ -n "$rel_path" ] || continue
			git -C "$WORKSPACE_DIR" checkout -- "$rel_path" 2>/dev/null || true
		done < <(node -e 'for (const p of JSON.parse(process.argv[1]).trackedPaths) console.log(p);' "$diff_json")
	fi
}

run_readonly_role() {
	local role="$1"
	local session_name="$2"
	local role_prompt="$3"
	local allowlist="$4"
	local required="$5"
	local json_keys="$6"
	local role_timeout="$7"
	local role_idle="$8"
	local task_msg="$9"
	local session_file="${SESSIONS_DIR}/${session_name}.jsonl"
	local log_file="${MILESTONE_OUT}/${session_name}.log"
	local pre_dirty
	local rc=0
	local extra_exts=()
	local lsp_tools_env="none"
	local artifact_schema=""
	local forbid_commands_json="[]"
	if [ "$role" = "code-review" ] || [ "$role" = "qa" ]; then
		extra_exts+=(-e "${PI_AGENT_DIR}/extensions/subagent.ts")
	fi
	if [ "$role" = "code-review" ] || [ "$role" = "rfc" ] || [ "$role" = "rfc-review" ]; then
		extra_exts+=(-e "${PI_AGENT_DIR}/extensions/lsp.ts")
		lsp_tools_env="lsp_definition,lsp_references,lsp_hover,lsp_symbols,lsp_diagnostics"
	fi
	if [ "$role" = "code-review" ]; then
		artifact_schema="code-review-v1"
		forbid_commands_json="$WF_REVIEW_FORBID_JSON"
	elif [ "$role" = "qa" ]; then
		artifact_schema="qa-v1"
		forbid_commands_json="$WF_QA_FORBID_JSON"
	fi

	pre_dirty="$(git -C "$WORKSPACE_DIR" status --porcelain -- ':(exclude).harness' ':(exclude)node_modules' 2>/dev/null || true)"
	: > "$log_file"
	run_guarded "${role_timeout:-$DEFAULT_ROLE_TIMEOUT}" "${role_idle:-$DEFAULT_IDLE_TIMEOUT}" "$session_file" "$log_file" \
		env \
		HARNESS_ROLE="$role" \
		HARNESS_ROLE_WRITE_ALLOWLIST="$allowlist" \
		HARNESS_ROLE_REQUIRED_ARTIFACT="$required" \
		HARNESS_ROLE_JSON_KEYS="$json_keys" \
		HARNESS_ROLE_ARTIFACT_SCHEMA="$artifact_schema" \
		HARNESS_ROLE_FORBID_COMMANDS="$forbid_commands_json" \
		HARNESS_LSP_TOOLS="$lsp_tools_env" \
		HARNESS_SUBAGENT_MAX_MODE="readonly" \
		HARNESS_BASE_COMMIT="$BASE_COMMIT" \
		pi \
		--agent-dir "$PI_AGENT_DIR" \
		--approve \
		--no-skills --skill "${PI_AGENT_DIR}/skills" \
		--no-extensions -e "${PI_AGENT_DIR}/extensions/loop-guard.ts" -e "${PI_AGENT_DIR}/extensions/bash-guard.ts" -e "${PI_AGENT_DIR}/extensions/role-guard.ts" "${extra_exts[@]}" \
		--no-prompt-templates --no-themes \
		--session "$session_file" \
		--provider "${BENCH_PROVIDER}" \
		--model "${BENCH_MODEL_ID}" \
		--thinking "${BENCH_THINKING}" \
		-p "@${role_prompt}" \
		"$task_msg" \
		>> "$log_file" 2>&1 || rc=$?

	cleanup_orphans
	guard_clean_tree "$role" "$pre_dirty"
	record_role "$role" "$rc" "${session_name}.jsonl"
	return 0
}

run_builder_session() {
	local session_name="$1"
	local prompt_file="$2"
	local task_msg="$3"
	local log_file="$4"
	local session_timeout="${5:-$BENCH_TIMEOUT}"
	local session_idle="${6:-$DEFAULT_IDLE_TIMEOUT}"
	local session_file="${SESSIONS_DIR}/${session_name}.jsonl"
	local rc=0
	local skill_args=(--no-skills --skill "${PI_AGENT_DIR}/skills")
	if [ -d "${WORKSPACE_DIR}/.pi/skills" ]; then
		skill_args+=(--skill "${WORKSPACE_DIR}/.pi/skills")
	fi

	: > "$log_file"
	run_guarded "$session_timeout" "$session_idle" "$session_file" "$log_file" \
		pi \
		--agent-dir "$PI_AGENT_DIR" \
		--approve \
		"${skill_args[@]}" \
		--no-extensions -e builtin:mcp -e "${PI_AGENT_DIR}/extensions/loop-guard.ts" -e "${PI_AGENT_DIR}/extensions/bash-guard.ts" -e "${PI_AGENT_DIR}/extensions/lsp.ts" -e "${PI_AGENT_DIR}/extensions/subagent.ts" -e "${PI_AGENT_DIR}/extensions/verification-loop.ts" -e "${PI_AGENT_DIR}/extensions/boundary-guard.ts" -e "${PI_AGENT_DIR}/extensions/milestone-settle.ts" \
		--no-prompt-templates --no-themes \
		--session "$session_file" \
		--provider "${BENCH_PROVIDER}" \
		--model "${BENCH_MODEL_ID}" \
		--thinking "${BENCH_THINKING}" \
		-p "@${prompt_file}" \
		"$task_msg" \
		>> "$log_file" 2>&1 || rc=$?

	cleanup_orphans
	return "$rc"
}

start_probe() {
	local log_file="$1"
	PROBE_PID=""
	if [ "$WF_PROBE" = "true" ] && [ -f "${OPT_DIR}/bench-scripts/probe-runtime-ux.mjs" ]; then
		if [ "$WF_REVIEW" = "true" ]; then
			node "${OPT_DIR}/bench-scripts/probe-runtime-ux.mjs" "$WORKSPACE_DIR" --build-only > "$log_file" 2>&1 || true
			node "${OPT_DIR}/bench-scripts/probe-runtime-ux.mjs" "$WORKSPACE_DIR" "${WORKSPACE_DIR}/.harness/qa-probe" --skip-build >> "$log_file" 2>&1 &
			PROBE_PID=$!
		else
			node "${OPT_DIR}/bench-scripts/probe-runtime-ux.mjs" "$WORKSPACE_DIR" "${WORKSPACE_DIR}/.harness/qa-probe" > "$log_file" 2>&1 || true
		fi
	fi
}

consolidate_blocking() {
	node "${OPT_DIR}/bench-scripts/consolidate-blockers.mjs" brief "$WORKSPACE_DIR"
}

should_rerun_qa_after_remediation() {
	local prev_summary="$1"
	local pre_head="$2"
	local post_head="$3"
	local changed_files=""
	if [ -n "$pre_head" ] && [ -n "$post_head" ] && [ "$pre_head" != "$post_head" ]; then
		changed_files="$(git -C "$WORKSPACE_DIR" diff --name-only "${pre_head}..${post_head}" 2>/dev/null || true)"
	fi
	node -e '
const summary = JSON.parse(process.argv[1]);
const watchGlobs = JSON.parse(process.argv[2]);
const preHead = process.argv[3];
const postHead = process.argv[4];
const changed = String(process.argv[5] || "").split("\n").map((s) => s.trim()).filter(Boolean);

const qaWasClean =
  Number(summary.blockingQa || 0) === 0 &&
  Number(summary.probeHard || 0) === 0 &&
  summary.qaVerdict === "pass";
if (!qaWasClean) {
  console.log("true");
  process.exit(0);
}
if (preHead && postHead && preHead === postHead) {
  console.log("false");
  process.exit(0);
}
if (!Array.isArray(watchGlobs) || watchGlobs.length === 0) {
  console.log("true");
  process.exit(0);
}
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const globToRe = (glob) => {
  const p = glob.replace(/\/+$/, "");
  let out = "";
  for (let i = 0; i < p.length; ) {
    const ch = p[i];
    if (ch === "*") {
      if (p[i + 1] === "*") {
        if (p[i + 2] === "/") { out += "(?:.*/)?"; i += 3; continue; }
        out += ".*"; i += 2; continue;
      }
      out += "[^/]*"; i += 1;
    } else if (ch === "?") {
      out += "[^/]"; i += 1;
    } else if (ch === "{") {
      const end = p.indexOf("}", i);
      if (end === -1) { out += "\\{"; i += 1; }
      else { out += `(?:${p.slice(i + 1, end).split(",").map(esc).join("|")})`; i = end + 1; }
    } else {
      out += esc(ch); i += 1;
    }
  }
  return new RegExp(`^${out}$`);
};
const regexes = watchGlobs.map(globToRe);
const touched = changed.some((f) => regexes.some((re) => re.test(f)));
console.log(touched ? "true" : "false");
' "$prev_summary" "$WF_QA_WATCH_JSON" "$pre_head" "$post_head" "$changed_files"
}

if [ "$WF_RFC" = "true" ]; then
	MILESTONE_SPEC="$(cat "$MILESTONE_PROMPT" 2>/dev/null || true)"
	RFC_ADVISORY_NOTE=""
	if [ -s "${WORKSPACE_DIR}/.harness/open-advisories.json" ]; then
		RFC_ADVISORY_NOTE=$'\n\nAlso review `.harness/open-advisories.json` for prior minor QA polish notes worth addressing cleanly while touching related UI/flows.'
	fi
	run_readonly_role "rfc" "m${BENCH_MILESTONE}-rfc" "${PI_AGENT_DIR}/roles/rfc.md" \
		".harness/rfc.md" ".harness/rfc.md" "" "$WF_RFC_TIMEOUT" "$WF_RFC_IDLE" \
		"Milestone ${BENCH_MILESTONE} specification:

${MILESTONE_SPEC}${RFC_ADVISORY_NOTE}

Write .harness/rfc.md now."

	if [ -s "${WORKSPACE_DIR}/.harness/rfc.md" ]; then
		run_readonly_role "rfc-review" "m${BENCH_MILESTONE}-rfc-review" "${PI_AGENT_DIR}/roles/rfc-review.md" \
			".harness/rfc-review.md" ".harness/rfc-review.md" "" "$WF_RFC_TIMEOUT" "$WF_RFC_IDLE" \
			"Milestone ${BENCH_MILESTONE} specification:

${MILESTONE_SPEC}

Review .harness/rfc.md and write .harness/rfc-review.md now."
	fi
fi

PI_RC=0
run_builder_session "m${BENCH_MILESTONE}" "$MILESTONE_PROMPT" "Execute Milestone ${BENCH_MILESTONE} now." "${MILESTONE_OUT}/pi-output.log" "$BENCH_TIMEOUT" "$DEFAULT_IDLE_TIMEOUT" || PI_RC=$?
echo "${PI_RC}" > "${MILESTONE_OUT}/pi-exit-code.txt"
record_role "build" "$PI_RC" "m${BENCH_MILESTONE}.jsonl"

BUILDER_HEAD="$(git -C "$WORKSPACE_DIR" rev-parse HEAD 2>/dev/null || true)"
BUILDER_DIRTY="$(git -C "$WORKSPACE_DIR" status --porcelain -- ':(exclude).harness' ':(exclude)node_modules' 2>/dev/null || true)"
BUILDER_ZERO_DIFF="false"
if [ "$PI_RC" -eq 0 ] && [ -n "$BASE_COMMIT" ] && [ "$BUILDER_HEAD" = "$BASE_COMMIT" ] && [ -z "$BUILDER_DIRTY" ]; then
	BUILDER_ZERO_DIFF="true"
	echo "WARNING: Milestone ${BENCH_MILESTONE} Builder exited 0 with zero workspace changes." >&2
fi

BLOCKING_BEFORE="null"
BLOCKING_AFTER="null"
TOTAL_BLOCKING=-1
REM_ROUNDS_RUN=0
RUN_ROLES_AFTER_BUILDER="false"
RECOVERED_FROM_TIMEOUT="false"

if { [ "$WF_REVIEW" = "true" ] || [ "$WF_QA" = "true" ] || [ "$WF_PROBE" = "true" ]; }; then
	if [ "$PI_RC" -eq 0 ]; then
		RUN_ROLES_AFTER_BUILDER="true"
	elif [ "$PI_RC" -eq 124 ] && [ "$WF_CONTINUE_ON_TIMEOUT" = "true" ]; then
		HAS_CHANGES="false"
		if [ -n "$BUILDER_DIRTY" ] || { [ -n "$BASE_COMMIT" ] && [ "$BUILDER_HEAD" != "$BASE_COMMIT" ]; }; then
			HAS_CHANGES="true"
		fi
		if [ "$HAS_CHANGES" = "true" ]; then
			PRE_CHECK_RC=0; timeout 300s npm run check > "${MILESTONE_OUT}/timeout-recovery-check.log" 2>&1 || PRE_CHECK_RC=$?
			PRE_BUILD_RC=0; timeout 300s npm run build > "${MILESTONE_OUT}/timeout-recovery-build.log" 2>&1 || PRE_BUILD_RC=$?
			if [ "$PRE_CHECK_RC" -eq 0 ] && [ "$PRE_BUILD_RC" -eq 0 ]; then
				echo "NOTE: Milestone ${BENCH_MILESTONE} Builder timed out (124) with buildable changes; running post-build roles for recovery." >&2
				RUN_ROLES_AFTER_BUILDER="true"
			fi
		fi
	fi
fi

if [ "$RUN_ROLES_AFTER_BUILDER" = "true" ]; then
	MILESTONE_SPEC="$(cat "$MILESTONE_PROMPT" 2>/dev/null || true)"
	start_probe "${MILESTONE_OUT}/probe-runtime-ux.log"

	if [ "$WF_REVIEW" = "true" ]; then
		REVIEW_OPEN_BLOCKERS_NOTE=""
		if [ -s "${WORKSPACE_DIR}/.harness/open-blockers.json" ]; then
			REVIEW_OPEN_BLOCKERS_NOTE=$'\n\nAlso verify whether every carried-over item in `.harness/open-blockers.json` is resolved; re-report any that still persist as blocking.'
		fi
		REVIEW_GATE_DIFF_NOTE=""
		if [ -f "${OPT_DIR}/bench-scripts/consolidate-blockers.mjs" ]; then
			GATE_DIFF_OUT="$(node "${OPT_DIR}/bench-scripts/consolidate-blockers.mjs" config-diff "$WORKSPACE_DIR" "${BASE_COMMIT:-HEAD~1}" 2>/dev/null || true)"
			if [ -n "$GATE_DIFF_OUT" ]; then
				REVIEW_GATE_DIFF_NOTE=$'\n\n'"${GATE_DIFF_OUT}"
			fi
		fi
		run_readonly_role "code-review" "m${BENCH_MILESTONE}-review" "${PI_AGENT_DIR}/roles/code-review.md" \
			".harness/review.json" ".harness/review.json" "verdict,summary,findings" "$WF_REVIEW_TIMEOUT" "$WF_REVIEW_IDLE" \
			"Audit Milestone ${BENCH_MILESTONE} changes (diff base: ${BASE_COMMIT:-HEAD~1}). Milestone spec:

${MILESTONE_SPEC}${REVIEW_OPEN_BLOCKERS_NOTE}${REVIEW_GATE_DIFF_NOTE}

Write .harness/review.json now."
	fi

	if [ -n "$PROBE_PID" ]; then
		wait "$PROBE_PID" || true
		PROBE_PID=""
	fi

	if [ "$WF_QA" = "true" ]; then
		QA_OPEN_BLOCKERS_NOTE=""
		if [ -s "${WORKSPACE_DIR}/.harness/open-blockers.json" ]; then
			QA_OPEN_BLOCKERS_NOTE=$'\n\nAlso verify whether every carried-over item in `.harness/open-blockers.json` is resolved; re-report any that still persist as blocking.'
		fi
		run_readonly_role "qa" "m${BENCH_MILESTONE}-qa" "${PI_AGENT_DIR}/roles/qa.md" \
			".harness/qa-report.json,.harness/qa-scratch/**" ".harness/qa-report.json" "verdict,summary,defects" "$WF_QA_TIMEOUT" "$WF_QA_IDLE" \
			"Perform exploratory QA for Milestone ${BENCH_MILESTONE}. Milestone spec:

${MILESTONE_SPEC}${QA_OPEN_BLOCKERS_NOTE}

Write .harness/qa-report.json now."
	fi

	if [ "$WF_REVIEW" = "true" ] || [ "$WF_QA" = "true" ] || [ "$WF_PROBE" = "true" ]; then
		BLOCKING_BEFORE="$(consolidate_blocking)"
		BLOCKING_AFTER="$BLOCKING_BEFORE"
		TOTAL_BLOCKING="$(node -e "console.log(JSON.parse(process.argv[1]).total)" "$BLOCKING_BEFORE")"

		if [ "$WF_REM" = "true" ] && [ "$TOTAL_BLOCKING" -gt 0 ]; then
			for ROUND in $(seq 1 "$WF_MAX_ROUNDS"); do
				REM_ROUNDS_RUN="$ROUND"
				PRE_FIX_HEAD="$(git -C "$WORKSPACE_DIR" rev-parse HEAD 2>/dev/null || true)"
				REM_RC=0
				run_builder_session "m${BENCH_MILESTONE}-fix-${ROUND}" "${PI_AGENT_DIR}/roles/remediate.md" \
					"Fix all blocking items in .harness/remediation-brief.md for Milestone ${BENCH_MILESTONE} (round ${ROUND}/${WF_MAX_ROUNDS})." \
					"${MILESTONE_OUT}/m${BENCH_MILESTONE}-fix-${ROUND}.log" "$WF_REM_TIMEOUT" "$WF_REM_IDLE" || REM_RC=$?
				record_role "remediate" "$REM_RC" "m${BENCH_MILESTONE}-fix-${ROUND}.jsonl"

				POST_FIX_HEAD="$(git -C "$WORKSPACE_DIR" rev-parse HEAD 2>/dev/null || true)"
				NEED_QA="$(should_rerun_qa_after_remediation "$BLOCKING_AFTER" "$PRE_FIX_HEAD" "$POST_FIX_HEAD")"

				if [ "$NEED_QA" = "true" ]; then
					start_probe "${MILESTONE_OUT}/probe-runtime-ux-r${ROUND}.log"
				fi

				if [ "$WF_REVIEW" = "true" ]; then
					REVIEW_REM_DIFF="${PRE_FIX_HEAD:-${BASE_COMMIT:-HEAD~1}}..HEAD"
					REM_GATE_DIFF_NOTE=""
					if [ -f "${OPT_DIR}/bench-scripts/consolidate-blockers.mjs" ]; then
						REM_GATE_DIFF_OUT="$(node "${OPT_DIR}/bench-scripts/consolidate-blockers.mjs" config-diff "$WORKSPACE_DIR" "${PRE_FIX_HEAD:-${BASE_COMMIT:-HEAD~1}}" 2>/dev/null || true)"
						if [ -n "$REM_GATE_DIFF_OUT" ]; then
							REM_GATE_DIFF_NOTE=$'\n\n'"${REM_GATE_DIFF_OUT}"
						fi
					fi
					run_readonly_role "code-review" "m${BENCH_MILESTONE}-review-r${ROUND}" "${PI_AGENT_DIR}/roles/code-review.md" \
						".harness/review.json" ".harness/review.json" "verdict,summary,findings" "$WF_REVIEW_TIMEOUT" "$WF_REVIEW_IDLE" \
						"Re-audit Milestone ${BENCH_MILESTONE} after remediation round ${ROUND}. First read .harness/remediation-brief.md and verify whether every prior blocking finding is resolved, then inspect the remediation diff (${REVIEW_REM_DIFF}) for regressions introduced by the fix (use ${BASE_COMMIT:-HEAD~1}..HEAD only for surrounding context — do not expand scope with unrelated fresh nitpicks).${REM_GATE_DIFF_NOTE} Write .harness/review.json now."
				fi
				if [ -n "$PROBE_PID" ]; then
					wait "$PROBE_PID" || true
					PROBE_PID=""
				fi
				if [ "$WF_QA" = "true" ] && [ "$NEED_QA" = "true" ]; then
					run_readonly_role "qa" "m${BENCH_MILESTONE}-qa-r${ROUND}" "${PI_AGENT_DIR}/roles/qa.md" \
						".harness/qa-report.json,.harness/qa-scratch/**" ".harness/qa-report.json" "verdict,summary,defects" "$WF_QA_TIMEOUT" "$WF_QA_IDLE" \
						"Re-run exploratory QA for Milestone ${BENCH_MILESTONE} after remediation round ${ROUND}. Prioritize verifying any prior QA defects in .harness/remediation-brief.md and flows touched by the remediation diff (${PRE_FIX_HEAD:-${BASE_COMMIT:-HEAD~1}}..HEAD). Write .harness/qa-report.json now."
				fi
				BLOCKING_AFTER="$(consolidate_blocking)"
				TOTAL_BLOCKING="$(node -e "console.log(JSON.parse(process.argv[1]).total)" "$BLOCKING_AFTER")"
				if [ "$TOTAL_BLOCKING" -eq 0 ]; then
					break
				fi
			done
		fi

		node "${OPT_DIR}/bench-scripts/consolidate-blockers.mjs" carry "$WORKSPACE_DIR" "$BENCH_MILESTONE" "$TOTAL_BLOCKING"
	fi
fi

for art in settle-flagged.json boundary.log handoff.md rfc.md rfc-review.md review.json qa-report.json remediation-brief.md open-blockers.json open-advisories.json; do
	if [ -f "${WORKSPACE_DIR}/.harness/${art}" ]; then
		cp "${WORKSPACE_DIR}/.harness/${art}" "${MILESTONE_OUT}/${art}" || true
	fi
done
if [ -f "${WORKSPACE_DIR}/.harness/subagents/index.jsonl" ]; then
	cp "${WORKSPACE_DIR}/.harness/subagents/index.jsonl" "${MILESTONE_OUT}/subagents-index.jsonl" || true
fi
if [ -d "${WORKSPACE_DIR}/.harness/qa-probe" ]; then
	rm -rf "${MILESTONE_OUT}/qa-probe"
	cp -a "${WORKSPACE_DIR}/.harness/qa-probe" "${MILESTONE_OUT}/qa-probe" || true
fi

if [ -f "${OPT_DIR}/bench-scripts/collect-garden.mjs" ]; then
	if [ -n "${BASE_COMMIT}" ]; then
		node "${OPT_DIR}/bench-scripts/collect-garden.mjs" "$WORKSPACE_DIR" "${MILESTONE_OUT}/garden.json" --base "${BASE_COMMIT}" || true
	else
		node "${OPT_DIR}/bench-scripts/collect-garden.mjs" "$WORKSPACE_DIR" "${MILESTONE_OUT}/garden.json" || true
	fi
fi

if [ -f "${OPT_DIR}/bench-scripts/run-probes.sh" ]; then
	bash "${OPT_DIR}/bench-scripts/run-probes.sh" "$WORKSPACE_DIR" "${MILESTONE_OUT}/evidence" || true
fi

CHECK_RC=0; timeout 600s npm run check > "${MILESTONE_OUT}/check.log" 2>&1 || CHECK_RC=$?
LINT_RC=0;  timeout 600s npm run lint  > "${MILESTONE_OUT}/lint.log"  2>&1 || LINT_RC=$?
TEST_RC=0;  timeout 600s npm test      > "${MILESTONE_OUT}/test.log"  2>&1 || TEST_RC=$?
BUILD_RC=0; timeout 600s npm run build > "${MILESTONE_OUT}/build.log" 2>&1 || BUILD_RC=$?

EFFECTIVE_RC="$PI_RC"
if [ "$PI_RC" -eq 124 ] && [ "$RUN_ROLES_AFTER_BUILDER" = "true" ] && [ "$TOTAL_BLOCKING" -eq 0 ] \
	&& [ "$CHECK_RC" -eq 0 ] && [ "$LINT_RC" -eq 0 ] && [ "$TEST_RC" -eq 0 ] && [ "$BUILD_RC" -eq 0 ]; then
	RECOVERED_FROM_TIMEOUT="true"
	EFFECTIVE_RC=0
	echo "NOTE: Milestone ${BENCH_MILESTONE} recovered cleanly from Builder timeout (124) after post-build roles passed." >&2
fi

cat > "${MILESTONE_OUT}/checks.json" <<JSON
{
  "milestone": ${BENCH_MILESTONE},
  "piExitCode": ${EFFECTIVE_RC},
  "builderExitCode": ${PI_RC},
  "check": ${CHECK_RC},
  "lint": ${LINT_RC},
  "test": ${TEST_RC},
  "build": ${BUILD_RC}
}
JSON

if [ "$EFFECTIVE_RC" -eq 0 ] && [ "$CHECK_RC" -eq 0 ] && [ "$LINT_RC" -eq 0 ] && [ "$TEST_RC" -eq 0 ] && [ "$BUILD_RC" -eq 0 ]; then
	if [ -f "${OPT_DIR}/bench-scripts/check-ratchet.mjs" ]; then
		node "${OPT_DIR}/bench-scripts/check-ratchet.mjs" update "$WORKSPACE_DIR" > "${MILESTONE_OUT}/ratchet-update.log" 2>&1 || true
		if [ -f "${WORKSPACE_DIR}/.harness/ratchet-baseline.json" ]; then
			cp "${WORKSPACE_DIR}/.harness/ratchet-baseline.json" "${MILESTONE_OUT}/ratchet.json" || true
		fi
	fi
fi

node -e '
const fs = require("node:fs");
const path = require("node:path");
const lines = fs.readFileSync(process.argv[1], "utf8").split("\n").filter(Boolean);
const sessions = lines.map((l) => JSON.parse(l));
const summary = {
  workflow: JSON.parse(process.argv[2]),
  skipRoles: process.argv[3] === "1",
  builderExitCode: Number(process.argv[7]),
  builderZeroDiff: process.argv[8] === "true",
  recoveredFromTimeout: process.argv[9] === "true",
  remediationRoundsRun: Number(process.argv[4]),
  blockingBefore: JSON.parse(process.argv[5]),
  blockingAfter: JSON.parse(process.argv[6]),
  sessions,
};
fs.writeFileSync(path.join(process.argv[10], "roles.json"), JSON.stringify(summary, null, 2) + "\n", "utf8");
' "$ROLES_LOG_FILE" "$WF_JSON" "$SKIP_ROLES" "$REM_ROUNDS_RUN" "$BLOCKING_BEFORE" "$BLOCKING_AFTER" "$PI_RC" "$BUILDER_ZERO_DIFF" "$RECOVERED_FROM_TIMEOUT" "$MILESTONE_OUT"

exit "${EFFECTIVE_RC}"
