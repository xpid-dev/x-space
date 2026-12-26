#!/usr/bin/env bash
# run-milestone.sh — Container-side per-milestone orchestrator.
#
# Runs inside the benchmark container against /workspace (rw), /sessions (rw),
# and /milestone-out (rw). Reads optional `workflow` and `runtimeProbe`
# sections from /workspace/harness-policy.json so non-workflow repos stay on a
# single Builder session, while workflow-enabled repos run:
#   RFC -> Skeptical RFC Review -> Builder -> Runtime Probe + Blind Code Review
#   + Exploratory QA -> bounded Remediation rounds -> Garden/Probes/Checks -> Ratchet update.
set -euo pipefail

export HOME="${HOME:-/tmp/bench-home}"
export XDG_CONFIG_HOME="${XDG_CONFIG_HOME:-$HOME/.config}"
export XDG_CACHE_HOME="${XDG_CACHE_HOME:-$HOME/.cache}"
mkdir -p "$HOME" "$XDG_CONFIG_HOME" "$XDG_CACHE_HOME" /tmp/pi-agent

if [ -n "${BENCH_EXTRA_HOSTS:-}" ]; then
	printf "%s\n" "$BENCH_EXTRA_HOSTS" >> /etc/hosts 2>/dev/null || true
fi

cp -a /opt/pi-config/. /tmp/pi-agent/
rm -f /tmp/pi-agent/AGENTS.md
cp /run/models/models.json /tmp/pi-agent/models.json

if [ -z "${IMPECCABLE_BROWSER:-}" ]; then
	CHROME_BIN="$(ls /ms-playwright/chromium-*/chrome-linux*/chrome 2>/dev/null | head -n 1 || true)"
	if [ -n "$CHROME_BIN" ]; then
		export IMPECCABLE_BROWSER="$CHROME_BIN"
	fi
fi

if [ ! -e /workspace/node_modules ] && [ -d /opt/starter-deps/node_modules ]; then
	ln -s /opt/starter-deps/node_modules /workspace/node_modules
fi

cd /workspace
BASE_COMMIT="$(git -C /workspace rev-parse HEAD 2>/dev/null || true)"
export HARNESS_BASE_COMMIT="$BASE_COMMIT"
export HARNESS_AGENT_DIR=/tmp/pi-agent
export BENCH_PROVIDER BENCH_MODEL_ID BENCH_THINKING

SKIP_ROLES="${BENCH_SKIP_ROLES:-0}"
MILESTONE_PROMPT="/tmp/pi-agent/prompts/m${BENCH_MILESTONE}.md"
DEFAULT_ROLE_TIMEOUT="${BENCH_ROLE_TIMEOUT:-10800}"
DEFAULT_IDLE_TIMEOUT="${BENCH_IDLE_TIMEOUT:-1800}"

# Clear per-milestone .harness/ outputs while preserving handoff.md and
# ratchet-baseline.json so cross-milestone memory stays intact.
rm -rf \
	/workspace/.harness/settle-flagged.json \
	/workspace/.harness/completion-flagged.json \
	/workspace/.harness/handoff-flagged.json \
	/workspace/.harness/garden-flagged.json \
	/workspace/.harness/defects-flagged.json \
	/workspace/.harness/role-*-flagged.json \
	/workspace/.harness/boundary.log \
	/workspace/.harness/garden.json \
	/workspace/.harness/verification.log \
	/workspace/.harness/completion-gates.log \
	/workspace/.harness/test-determinism.log \
	/workspace/.harness/arch-boundaries.log \
	/workspace/.harness/rfc.md \
	/workspace/.harness/rfc-review.md \
	/workspace/.harness/review.json \
	/workspace/.harness/qa-report.json \
	/workspace/.harness/remediation-brief.md \
	/workspace/.harness/qa-probe \
	/workspace/.harness/qa-scratch \
	/workspace/.harness/scratch

# Parse policy.workflow and policy.runtimeProbe flags (fail closed on malformed or unsupported policy).
if [ -f /workspace/harness-policy.json ]; then
	node -e '
const fs = require("node:fs");
const raw = fs.readFileSync("/workspace/harness-policy.json", "utf8");
let parsed;
try { parsed = JSON.parse(raw); } catch (err) {
  console.error(`ERROR: invalid /workspace/harness-policy.json: ${err.message}`);
  process.exit(2);
}
if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
  console.error("ERROR: /workspace/harness-policy.json must be a JSON object.");
  process.exit(2);
}
if (parsed.schema_version !== undefined && parsed.schema_version !== 1) {
  console.error(`ERROR: unsupported harness-policy.json schema_version: ${parsed.schema_version} (supported: 1).`);
  process.exit(2);
}
' || exit 2
fi

WF_JSON="$(node -e '
const fs = require("node:fs");
let p = {};
if (fs.existsSync("/workspace/harness-policy.json")) {
  p = JSON.parse(fs.readFileSync("/workspace/harness-policy.json", "utf8"));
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
console.log(JSON.stringify({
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
  remediation: remEnabled && remMax > 0,
  remediationTimeout: timeoutOf(rem, 10800),
  remediationIdleTimeout: idleOf(rem, 1800),
  maxRounds: remMax,
  continueRolesOnTimeout,
  hasProbe,
  orphanPatterns
}));
')"

get_wf() {
	node -e "const o = JSON.parse(process.argv[1]); console.log(String(o[process.argv[2]]));" "$WF_JSON" "$1"
}

WF_RFC="$(get_wf rfcReview)"
WF_RFC_TIMEOUT="$(get_wf rfcTimeout)"
WF_RFC_IDLE="$(get_wf rfcIdleTimeout)"
WF_REVIEW="$(get_wf codeReview)"
WF_REVIEW_TIMEOUT="$(get_wf codeReviewTimeout)"
WF_REVIEW_IDLE="$(get_wf codeReviewIdleTimeout)"
WF_QA="$(get_wf qa)"
WF_QA_TIMEOUT="$(get_wf qaTimeout)"
WF_QA_IDLE="$(get_wf qaIdleTimeout)"
WF_REM="$(get_wf remediation)"
WF_REM_TIMEOUT="$(get_wf remediationTimeout)"
WF_REM_IDLE="$(get_wf remediationIdleTimeout)"
WF_MAX_ROUNDS="$(get_wf maxRounds)"
WF_CONTINUE_ON_TIMEOUT="$(get_wf continueRolesOnTimeout)"
WF_PROBE="$(get_wf hasProbe)"

if [ "$SKIP_ROLES" = "1" ]; then
	WF_RFC="false"
	WF_REVIEW="false"
	WF_QA="false"
	WF_REM="false"
fi

ROLES_LOG_FILE="/tmp/roles-events.jsonl"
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
	if [ -f /opt/bench-scripts/run-with-watchdog.mjs ]; then
		node /opt/bench-scripts/run-with-watchdog.mjs \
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
	post_dirty="$(git -C /workspace status --porcelain -- ':(exclude).harness' ':(exclude)node_modules' 2>/dev/null || true)"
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
		} >> /milestone-out/role-boundary-violation.txt
		while IFS= read -r rel_path; do
			[ -n "$rel_path" ] || continue
			git -C /workspace checkout -- "$rel_path" 2>/dev/null || true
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
	local session_file="/sessions/${session_name}.jsonl"
	local log_file="/milestone-out/${session_name}.log"
	local pre_dirty
	local rc=0
	local extra_exts=()
	local lsp_tools_env="none"
	local artifact_schema=""
	local forbid_commands_json="[]"
	if [ "$role" = "code-review" ] || [ "$role" = "qa" ]; then
		extra_exts+=(-e /tmp/pi-agent/extensions/subagent.ts)
	fi
	if [ "$role" = "code-review" ] || [ "$role" = "rfc" ] || [ "$role" = "rfc-review" ]; then
		extra_exts+=(-e /tmp/pi-agent/extensions/lsp.ts)
		lsp_tools_env="lsp_definition,lsp_references,lsp_hover,lsp_symbols,lsp_diagnostics"
	fi
	if [ "$role" = "code-review" ]; then
		artifact_schema="code-review-v1"
		forbid_commands_json="$(node -e 'const o = JSON.parse(process.argv[1]); console.log(JSON.stringify(o.codeReviewForbidCommands || []));' "$WF_JSON")"
	elif [ "$role" = "qa" ]; then
		artifact_schema="qa-v1"
		forbid_commands_json="$(node -e 'const o = JSON.parse(process.argv[1]); console.log(JSON.stringify(o.qaForbidCommands || []));' "$WF_JSON")"
	fi

	pre_dirty="$(git -C /workspace status --porcelain -- ':(exclude).harness' ':(exclude)node_modules' 2>/dev/null || true)"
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
		--agent-dir /tmp/pi-agent \
		--approve \
		--no-skills --skill /tmp/pi-agent/skills \
		--no-extensions -e /tmp/pi-agent/extensions/loop-guard.ts -e /tmp/pi-agent/extensions/bash-guard.ts -e /tmp/pi-agent/extensions/role-guard.ts "${extra_exts[@]}" \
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
	local session_file="/sessions/${session_name}.jsonl"
	local rc=0
	local skill_args=(--no-skills --skill /tmp/pi-agent/skills)
	if [ -d /workspace/.pi/skills ]; then
		skill_args+=(--skill /workspace/.pi/skills)
	fi

	: > "$log_file"
	run_guarded "$session_timeout" "$session_idle" "$session_file" "$log_file" \
		pi \
		--agent-dir /tmp/pi-agent \
		--approve \
		"${skill_args[@]}" \
		--no-extensions -e builtin:mcp -e /tmp/pi-agent/extensions/loop-guard.ts -e /tmp/pi-agent/extensions/bash-guard.ts -e /tmp/pi-agent/extensions/lsp.ts -e /tmp/pi-agent/extensions/web-search.ts -e /tmp/pi-agent/extensions/subagent.ts -e /tmp/pi-agent/extensions/verification-loop.ts -e /tmp/pi-agent/extensions/boundary-guard.ts -e /tmp/pi-agent/extensions/milestone-settle.ts \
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

consolidate_blocking() {
	node -e '
const fs = require("node:fs");
const readJson = (p) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return null; } };

const review = readJson("/workspace/.harness/review.json");
const qa = readJson("/workspace/.harness/qa-report.json");
const probe = readJson("/workspace/.harness/qa-probe/report.json");

const blockingReview = Array.isArray(review?.findings)
  ? review.findings.filter((f) => f && f.severity === "blocking")
  : [];
const blockingQa = Array.isArray(qa?.defects)
  ? qa.defects.filter((d) => d && d.severity === "blocking")
  : [];

const probeHard = [];
if (probe) {
  for (const e of probe.pageErrors || []) {
    probeHard.push(`pageerror [${e.viewport}]: ${e.message}`);
  }
  for (const e of probe.consoleErrors || []) {
    probeHard.push(`console.error [${e.viewport}]: ${e.text}`);
  }
  for (const [vp, data] of Object.entries(probe.viewports || {})) {
    if (data?.initialAudit?.horizontalOverflow) {
      probeHard.push(`horizontal overflow [${vp}] on initial load`);
    }
    if (data?.reload?.audit?.horizontalOverflow) {
      probeHard.push(`horizontal overflow [${vp}] after reload`);
    }
    for (const s of data?.steps || []) {
      if (s?.audit?.horizontalOverflow) {
        probeHard.push(`horizontal overflow [${vp}] after clicking "${s.label}"`);
      }
      if (s?.clickBlocked) {
        probeHard.push(`blocked click [${vp}] on "${s.label}": ${s.clickBlocked}`);
      }
    }
    for (const flow of data?.flows || []) {
      for (const s of flow?.steps || []) {
        if (s?.audit?.horizontalOverflow) {
          probeHard.push(`horizontal overflow [${vp}] in flow "${flow.name}" after "${s.label}"`);
        }
        if (s?.clickBlocked) {
          probeHard.push(`blocked click [${vp}] in flow "${flow.name}" on "${s.label}": ${s.clickBlocked}`);
        }
        if (probe.accessibilityMode === "blocking") {
          for (const v of s?.audit?.a11yViolations || []) {
            probeHard.push(`a11y [${vp}] in flow "${flow.name}" (${v.id}): ${v.help || ""}`);
          }
        }
      }
    }
    if (probe.accessibilityMode === "blocking") {
      for (const v of data?.initialAudit?.a11yViolations || []) {
        probeHard.push(`a11y [${vp}] on initial load (${v.id}): ${v.help || ""}`);
      }
    }
  }
}

const total = blockingReview.length + blockingQa.length + probeHard.length;
const reviewVerdict = typeof review?.verdict === "string" ? review.verdict : null;
const qaVerdict = typeof qa?.verdict === "string" ? qa.verdict : null;
const inconclusive = reviewVerdict === "inconclusive" || qaVerdict === "inconclusive";
const out = {
  blockingReview: blockingReview.length,
  blockingQa: blockingQa.length,
  probeHard: probeHard.length,
  total,
  reviewVerdict,
  qaVerdict,
  inconclusive,
};

if (total > 0) {
  const lines = [
    "# Remediation Brief",
    "",
    `Blocking findings to fix: **${total}** (codeReview=${blockingReview.length}, qa=${blockingQa.length}, runtimeProbe=${probeHard.length})`,
    "",
  ];
  if (blockingReview.length > 0) {
    lines.push("## Blocking Code Review Findings");
    for (const f of blockingReview) {
      lines.push(`- **${f.id || "REV"}** (${f.category || "issue"}) \`${f.location || "unknown"}\`: ${f.description || ""} — Evidence: ${f.evidence || "n/a"}`);
    }
    lines.push("");
  }
  if (blockingQa.length > 0) {
    lines.push("## Blocking QA Defects");
    for (const d of blockingQa) {
      const rawSteps = Array.isArray(d.steps_to_reproduce) ? d.steps_to_reproduce : (Array.isArray(d.stepsToReproduce) ? d.stepsToReproduce : []);
      const steps = rawSteps.join(" -> ");
      lines.push(`- **${d.id || "QA"}** [${d.viewport || "all"}]: ${d.symptom || ""} | Repro: ${steps} | Expected: ${d.expected || ""} | Observed: ${d.observed || ""} | Evidence: ${d.evidence || "n/a"}`);
    }
    lines.push("");
  }
  if (probeHard.length > 0) {
    lines.push("## Hard Runtime Probe Failures");
    for (const item of probeHard.slice(0, 20)) {
      lines.push(`- ${item}`);
    }
    lines.push("");
  }
  lines.push("Check `.harness/qa-probe/summary.md` and `.harness/qa-probe/filmstrip/*.png` for visual evidence.");
  fs.mkdirSync("/workspace/.harness", { recursive: true });
  fs.writeFileSync("/workspace/.harness/remediation-brief.md", lines.join("\n") + "\n", "utf8");
}

console.log(JSON.stringify(out));
'
}

# 1. Pre-code RFC & Skeptical Review
if [ "$WF_RFC" = "true" ]; then
	MILESTONE_SPEC="$(cat "$MILESTONE_PROMPT" 2>/dev/null || true)"
	run_readonly_role "rfc" "m${BENCH_MILESTONE}-rfc" "/tmp/pi-agent/roles/rfc.md" \
		".harness/rfc.md" ".harness/rfc.md" "" "$WF_RFC_TIMEOUT" "$WF_RFC_IDLE" \
		"Milestone ${BENCH_MILESTONE} specification:

${MILESTONE_SPEC}

Write .harness/rfc.md now."

	if [ -s /workspace/.harness/rfc.md ]; then
		run_readonly_role "rfc-review" "m${BENCH_MILESTONE}-rfc-review" "/tmp/pi-agent/roles/rfc-review.md" \
			".harness/rfc-review.md" ".harness/rfc-review.md" "" "$WF_RFC_TIMEOUT" "$WF_RFC_IDLE" \
			"Milestone ${BENCH_MILESTONE} specification:

${MILESTONE_SPEC}

Review .harness/rfc.md and write .harness/rfc-review.md now."
	fi
fi

# 2. Primary Builder session
PI_RC=0
run_builder_session "m${BENCH_MILESTONE}" "$MILESTONE_PROMPT" "Execute Milestone ${BENCH_MILESTONE} now." "/milestone-out/pi-output.log" "$BENCH_TIMEOUT" "$DEFAULT_IDLE_TIMEOUT" || PI_RC=$?
echo "${PI_RC}" > /milestone-out/pi-exit-code.txt
record_role "build" "$PI_RC" "m${BENCH_MILESTONE}.jsonl"

# Detect zero-diff Builder exit so silent tool failures (e.g. broken tool names)
# are surfaced immediately in roles.json and logs.
BUILDER_HEAD="$(git -C /workspace rev-parse HEAD 2>/dev/null || true)"
BUILDER_DIRTY="$(git -C /workspace status --porcelain -- ':(exclude).harness' ':(exclude)node_modules' 2>/dev/null || true)"
BUILDER_ZERO_DIFF="false"
if [ "$PI_RC" -eq 0 ] && [ -n "$BASE_COMMIT" ] && [ "$BUILDER_HEAD" = "$BASE_COMMIT" ] && [ -z "$BUILDER_DIRTY" ]; then
	BUILDER_ZERO_DIFF="true"
	echo "WARNING: Milestone ${BENCH_MILESTONE} Builder exited 0 with zero workspace changes." >&2
fi

# 3. Post-build Runtime Probe, Blind Code Review, Exploratory QA, and Remediation Loop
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
			PRE_CHECK_RC=0; timeout 300s npm run check > /milestone-out/timeout-recovery-check.log 2>&1 || PRE_CHECK_RC=$?
			PRE_BUILD_RC=0; timeout 300s npm run build > /milestone-out/timeout-recovery-build.log 2>&1 || PRE_BUILD_RC=$?
			if [ "$PRE_CHECK_RC" -eq 0 ] && [ "$PRE_BUILD_RC" -eq 0 ]; then
				echo "NOTE: Milestone ${BENCH_MILESTONE} Builder timed out (124) with buildable changes; running post-build roles for recovery." >&2
				RUN_ROLES_AFTER_BUILDER="true"
			fi
		fi
	fi
fi

if [ "$RUN_ROLES_AFTER_BUILDER" = "true" ]; then
	MILESTONE_SPEC="$(cat "$MILESTONE_PROMPT" 2>/dev/null || true)"

	if [ "$WF_PROBE" = "true" ] && [ -f /opt/bench-scripts/probe-runtime-ux.mjs ]; then
		node /opt/bench-scripts/probe-runtime-ux.mjs /workspace /workspace/.harness/qa-probe > /milestone-out/probe-runtime-ux.log 2>&1 || true
	fi

		if [ "$WF_REVIEW" = "true" ]; then
			REVIEW_OPEN_BLOCKERS_NOTE=""
			if [ -s /workspace/.harness/open-blockers.json ]; then
				REVIEW_OPEN_BLOCKERS_NOTE=$'\n\nAlso verify whether every carried-over item in `.harness/open-blockers.json` is resolved; re-report any that still persist as blocking.'
			fi
			run_readonly_role "code-review" "m${BENCH_MILESTONE}-review" "/tmp/pi-agent/roles/code-review.md" \
				".harness/review.json" ".harness/review.json" "verdict,summary,findings" "$WF_REVIEW_TIMEOUT" "$WF_REVIEW_IDLE" \
				"Audit Milestone ${BENCH_MILESTONE} changes (diff base: ${BASE_COMMIT:-HEAD~1}). Milestone spec:

${MILESTONE_SPEC}${REVIEW_OPEN_BLOCKERS_NOTE}

Write .harness/review.json now."
		fi

		if [ "$WF_QA" = "true" ]; then
			QA_OPEN_BLOCKERS_NOTE=""
			if [ -s /workspace/.harness/open-blockers.json ]; then
				QA_OPEN_BLOCKERS_NOTE=$'\n\nAlso verify whether every carried-over item in `.harness/open-blockers.json` is resolved; re-report any that still persist as blocking.'
			fi
			run_readonly_role "qa" "m${BENCH_MILESTONE}-qa" "/tmp/pi-agent/roles/qa.md" \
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
					REM_RC=0
					run_builder_session "m${BENCH_MILESTONE}-fix-${ROUND}" "/tmp/pi-agent/roles/remediate.md" \
						"Fix all blocking items in .harness/remediation-brief.md for Milestone ${BENCH_MILESTONE} (round ${ROUND}/${WF_MAX_ROUNDS})." \
						"/milestone-out/m${BENCH_MILESTONE}-fix-${ROUND}.log" "$WF_REM_TIMEOUT" "$WF_REM_IDLE" || REM_RC=$?
					record_role "remediate" "$REM_RC" "m${BENCH_MILESTONE}-fix-${ROUND}.jsonl"

					if [ "$WF_PROBE" = "true" ] && [ -f /opt/bench-scripts/probe-runtime-ux.mjs ]; then
						node /opt/bench-scripts/probe-runtime-ux.mjs /workspace /workspace/.harness/qa-probe > "/milestone-out/probe-runtime-ux-r${ROUND}.log" 2>&1 || true
					fi

					if [ "$WF_REVIEW" = "true" ]; then
						run_readonly_role "code-review" "m${BENCH_MILESTONE}-review-r${ROUND}" "/tmp/pi-agent/roles/code-review.md" \
							".harness/review.json" ".harness/review.json" "verdict,summary,findings" "$WF_REVIEW_TIMEOUT" "$WF_REVIEW_IDLE" \
							"Re-audit Milestone ${BENCH_MILESTONE} after remediation round ${ROUND} (diff base: ${BASE_COMMIT:-HEAD~1}). Write .harness/review.json now."
					fi
					if [ "$WF_QA" = "true" ]; then
						run_readonly_role "qa" "m${BENCH_MILESTONE}-qa-r${ROUND}" "/tmp/pi-agent/roles/qa.md" \
							".harness/qa-report.json,.harness/qa-scratch/**" ".harness/qa-report.json" "verdict,summary,defects" "$WF_QA_TIMEOUT" "$WF_QA_IDLE" \
							"Re-run exploratory QA for Milestone ${BENCH_MILESTONE} after remediation round ${ROUND}. Write .harness/qa-report.json now."
					fi
					BLOCKING_AFTER="$(consolidate_blocking)"
					TOTAL_BLOCKING="$(node -e "console.log(JSON.parse(process.argv[1]).total)" "$BLOCKING_AFTER")"
					if [ "$TOTAL_BLOCKING" -eq 0 ]; then
						break
					fi
				done
			fi

			# Carry unresolved blocking defects across milestones instead of wiping them.
			node -e '
const fs = require("node:fs");
const total = Number(process.argv[1]);
const milestone = `m${process.argv[2]}`;
const outPath = "/workspace/.harness/open-blockers.json";
const readJson = (p) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return null; } };
if (total <= 0) {
  try { fs.unlinkSync(outPath); } catch {}
  process.exit(0);
}
const items = [];
const review = readJson("/workspace/.harness/review.json");
for (const f of review?.findings || []) {
  if (f && f.severity === "blocking") {
    items.push({
      milestone,
      source: "code-review",
      id: f.id || "REV",
      location: f.location || "unknown",
      description: f.description || "",
      evidence: f.evidence || "",
    });
  }
}
const qa = readJson("/workspace/.harness/qa-report.json");
for (const d of qa?.defects || []) {
  if (d && d.severity === "blocking") {
    items.push({
      milestone,
      source: "qa",
      id: d.id || "QA",
      location: d.viewport || "all",
      description: d.symptom || "",
      evidence: d.evidence || "",
    });
  }
}
const probe = readJson("/workspace/.harness/qa-probe/report.json");
if (probe) {
  for (const e of probe.pageErrors || []) {
    items.push({ milestone, source: "runtime-probe", id: "PAGEERROR", location: e.viewport || "all", description: e.message || "", evidence: "" });
  }
  for (const e of probe.consoleErrors || []) {
    items.push({ milestone, source: "runtime-probe", id: "CONSOLE_ERROR", location: e.viewport || "all", description: e.text || "", evidence: "" });
  }
  for (const [vp, data] of Object.entries(probe.viewports || {})) {
    if (data?.initialAudit?.horizontalOverflow) items.push({ milestone, source: "runtime-probe", id: "OVERFLOW", location: vp, description: "horizontal overflow on initial load", evidence: "" });
    if (data?.reload?.audit?.horizontalOverflow) items.push({ milestone, source: "runtime-probe", id: "OVERFLOW", location: vp, description: "horizontal overflow after reload", evidence: "" });
    for (const s of data?.steps || []) {
      if (s?.audit?.horizontalOverflow) items.push({ milestone, source: "runtime-probe", id: "OVERFLOW", location: vp, description: `horizontal overflow after clicking "${s.label}"`, evidence: "" });
      if (s?.clickBlocked) items.push({ milestone, source: "runtime-probe", id: "BLOCKED_CLICK", location: vp, description: `blocked click on "${s.label}": ${s.clickBlocked}`, evidence: "" });
    }
    for (const flow of data?.flows || []) {
      for (const s of flow?.steps || []) {
        if (s?.audit?.horizontalOverflow) items.push({ milestone, source: "runtime-probe", id: "OVERFLOW", location: vp, description: `horizontal overflow in flow "${flow.name}" after "${s.label}"`, evidence: "" });
        if (s?.clickBlocked) items.push({ milestone, source: "runtime-probe", id: "BLOCKED_CLICK", location: vp, description: `blocked click in flow "${flow.name}" on "${s.label}": ${s.clickBlocked}`, evidence: "" });
        if (probe.accessibilityMode === "blocking") {
          for (const v of s?.audit?.a11yViolations || []) {
            items.push({ milestone, source: "runtime-probe", id: `A11Y_${v.id}`, location: vp, description: v.help || v.id, evidence: `flow ${flow.name}` });
          }
        }
      }
    }
    if (probe.accessibilityMode === "blocking") {
      for (const v of data?.initialAudit?.a11yViolations || []) {
        items.push({ milestone, source: "runtime-probe", id: `A11Y_${v.id}`, location: vp, description: v.help || v.id, evidence: "initial load" });
      }
    }
  }
}
fs.mkdirSync("/workspace/.harness", { recursive: true });
fs.writeFileSync(outPath, JSON.stringify({ updatedAt: new Date().toISOString(), milestone, items }, null, 2) + "\n", "utf8");
' "$TOTAL_BLOCKING" "$BENCH_MILESTONE"
		fi
fi

# 4. Surface milestone .harness artifacts for auditability
for art in settle-flagged.json boundary.log handoff.md rfc.md rfc-review.md review.json qa-report.json remediation-brief.md open-blockers.json; do
	if [ -f "/workspace/.harness/${art}" ]; then
		cp "/workspace/.harness/${art}" "/milestone-out/${art}" || true
	fi
done
if [ -d /workspace/.harness/qa-probe ]; then
	rm -rf /milestone-out/qa-probe
	cp -a /workspace/.harness/qa-probe /milestone-out/qa-probe || true
fi

# 5. Collect post-milestone rot telemetry & objective evidence probes
if [ -f /opt/bench-scripts/collect-garden.mjs ]; then
	if [ -n "${BASE_COMMIT}" ]; then
		node /opt/bench-scripts/collect-garden.mjs /workspace /milestone-out/garden.json --base "${BASE_COMMIT}" || true
	else
		node /opt/bench-scripts/collect-garden.mjs /workspace /milestone-out/garden.json || true
	fi
fi

if [ -f /opt/bench-scripts/run-probes.sh ]; then
	bash /opt/bench-scripts/run-probes.sh /workspace /milestone-out/evidence || true
fi

# 6. Non-destructive per-milestone verification snapshot
CHECK_RC=0; timeout 600s npm run check > /milestone-out/check.log 2>&1 || CHECK_RC=$?
LINT_RC=0;  timeout 600s npm run lint  > /milestone-out/lint.log  2>&1 || LINT_RC=$?
TEST_RC=0;  timeout 600s npm test      > /milestone-out/test.log  2>&1 || TEST_RC=$?
BUILD_RC=0; timeout 600s npm run build > /milestone-out/build.log 2>&1 || BUILD_RC=$?

EFFECTIVE_RC="$PI_RC"
if [ "$PI_RC" -eq 124 ] && [ "$RUN_ROLES_AFTER_BUILDER" = "true" ] && [ "$TOTAL_BLOCKING" -eq 0 ] \
	&& [ "$CHECK_RC" -eq 0 ] && [ "$LINT_RC" -eq 0 ] && [ "$TEST_RC" -eq 0 ] && [ "$BUILD_RC" -eq 0 ]; then
	RECOVERED_FROM_TIMEOUT="true"
	EFFECTIVE_RC=0
	echo "NOTE: Milestone ${BENCH_MILESTONE} recovered cleanly from Builder timeout (124) after post-build roles passed." >&2
fi

cat > /milestone-out/checks.json <<JSON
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

# 7. Tighten monotonic quality ratchet when milestone is green
if [ "$EFFECTIVE_RC" -eq 0 ] && [ "$CHECK_RC" -eq 0 ] && [ "$LINT_RC" -eq 0 ] && [ "$TEST_RC" -eq 0 ] && [ "$BUILD_RC" -eq 0 ]; then
	if [ -f /opt/bench-scripts/check-ratchet.mjs ]; then
		node /opt/bench-scripts/check-ratchet.mjs update /workspace > /milestone-out/ratchet-update.log 2>&1 || true
		if [ -f /workspace/.harness/ratchet-baseline.json ]; then
			cp /workspace/.harness/ratchet-baseline.json /milestone-out/ratchet.json || true
		fi
	fi
fi

# 8. Summarize multi-role execution
node -e '
const fs = require("node:fs");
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
fs.writeFileSync("/milestone-out/roles.json", JSON.stringify(summary, null, 2) + "\n", "utf8");
' "$ROLES_LOG_FILE" "$WF_JSON" "$SKIP_ROLES" "$REM_ROUNDS_RUN" "$BLOCKING_BEFORE" "$BLOCKING_AFTER" "$PI_RC" "$BUILDER_ZERO_DIFF" "$RECOVERED_FROM_TIMEOUT"

exit "${EFFECTIVE_RC}"
