#!/usr/bin/env bash
# Runs inside the x-space benchmark container to produce a deterministic
# evaluation evidence bundle for a completed run.
set -euo pipefail

WORKSPACE="${1:-/workspace}"
SESSIONS_DIR="${2:-/sessions}"
EVAL_OUT="${3:-/eval-out}"
SCRIPTS_DIR="$(cd "$(dirname "$0")" && pwd)"

mkdir -p "${EVAL_OUT}/logs" "${EVAL_OUT}/screenshots"

# Ensure node_modules is available from pre-baked starter deps if missing
OPT_DIR="${BENCH_OPT_DIR:-/opt}"
if [ ! -e "${WORKSPACE}/node_modules" ] && [ -d "${OPT_DIR}/starter-deps/node_modules" ]; then
	ln -s "${OPT_DIR}/starter-deps/node_modules" "${WORKSPACE}/node_modules"
fi

cd "${WORKSPACE}"

META_TMP="$(mktemp -d)"
trap 'rm -rf "${META_TMP}"' EXIT

run_check() {
	local name="$1"
	local cmd="$2"
	local timeout_secs="${3:-600}"
	local log_file="${EVAL_OUT}/logs/${name}.log"
	local rc=0
	# Hang-killer backstop, not a budget: per-test timeouts provide diagnosis;
	# 600s default (1800s for e2e) leaves room for multi-milestone suites. rc=124 means hung, not slow.
	timeout "${timeout_secs}s" bash -lc "${cmd}" >"${log_file}" 2>&1 || rc=$?
	echo "${rc}"
}

run_check_bg() {
	local name="$1"
	local cmd="$2"
	local timeout_secs="${3:-600}"
	(
		local t=$SECONDS
		local rc
		rc="$(run_check "${name}" "${cmd}" "${timeout_secs}")"
		echo "${rc}" >"${META_TMP}/${name}.rc"
		echo "$((SECONDS - t))" >"${META_TMP}/${name}.secs"
	) &
}

# Sync SvelteKit types once up front so check/lint/test can run in parallel cleanly.
SYNC_RC=0
_t=$SECONDS
timeout 120s npx svelte-kit sync >"${EVAL_OUT}/logs/check.log" 2>&1 || SYNC_RC=$?
SYNC_SECS=$((SECONDS - _t))

if [ "${SYNC_RC}" -eq 0 ]; then
	run_check_bg check "npx svelte-check --tsconfig ./tsconfig.json --fail-on-warnings" 600; CHECK_PID=$!
	run_check_bg lint "npm run lint" 600; LINT_PID=$!
	run_check_bg test "npm test" 600; TEST_PID=$!
	wait "${CHECK_PID}" || true
	wait "${LINT_PID}" || true
	wait "${TEST_PID}" || true
	CHECK_RC="$(cat "${META_TMP}/check.rc" 2>/dev/null || echo 1)"
	CHECK_SECS="$((SYNC_SECS + $(cat "${META_TMP}/check.secs" 2>/dev/null || echo 0)))"
	LINT_RC="$(cat "${META_TMP}/lint.rc" 2>/dev/null || echo 1)"
	LINT_SECS="$(cat "${META_TMP}/lint.secs" 2>/dev/null || echo 0)"
	TEST_RC="$(cat "${META_TMP}/test.rc" 2>/dev/null || echo 1)"
	TEST_SECS="$(cat "${META_TMP}/test.secs" 2>/dev/null || echo 0)"
else
	CHECK_RC="${SYNC_RC}"
	CHECK_SECS="${SYNC_SECS}"
	run_check_bg lint "npm run lint" 600; LINT_PID=$!
	run_check_bg test "npm test" 600; TEST_PID=$!
	wait "${LINT_PID}" || true
	wait "${TEST_PID}" || true
	LINT_RC="$(cat "${META_TMP}/lint.rc" 2>/dev/null || echo 1)"
	LINT_SECS="$(cat "${META_TMP}/lint.secs" 2>/dev/null || echo 0)"
	TEST_RC="$(cat "${META_TMP}/test.rc" 2>/dev/null || echo 1)"
	TEST_SECS="$(cat "${META_TMP}/test.secs" 2>/dev/null || echo 0)"
fi

_t=$SECONDS; BUILD_RC="$(run_check build "npm run build")"; BUILD_SECS=$((SECONDS - _t))

# Static code metrics + Pi session JSONL telemetry (can run concurrently with E2E & probe)
ANALYZE_ARGS=()
if [ -d "${OPT_DIR}/starter" ]; then
	ANALYZE_ARGS+=(--reference-starter "${OPT_DIR}/starter")
fi
python3 "${SCRIPTS_DIR}/analyze_evidence.py" "${WORKSPACE}" "${SESSIONS_DIR}" "${EVAL_OUT}" ${ANALYZE_ARGS[@]+"${ANALYZE_ARGS[@]}"} &
ANALYZE_PID=$!

# E2E (port 4173) and screenshot/runtime probe (port 4179) run concurrently after build
E2E_RC=99
E2E_SECS=0
E2E_PID=""
if [ "${BUILD_RC}" -eq 0 ]; then
	run_check_bg e2e "npm run test:e2e" 1800
	E2E_PID=$!
else
	echo "Skipped E2E: build failed (exit ${BUILD_RC})" > "${EVAL_OUT}/logs/e2e.log"
fi

PROBE_RC=99
PROBE_SECS=0
PROBE_PID=""
if [ "${BUILD_RC}" -eq 0 ] && [ -f "${WORKSPACE}/build/index.html" ]; then
	(
		local_t=$SECONDS
		local_rc=0
		timeout 120s node "${SCRIPTS_DIR}/capture_screenshots.mjs" "${WORKSPACE}" "${EVAL_OUT}" \
			>"${EVAL_OUT}/logs/playwright-probe.log" 2>&1 || local_rc=$?
		echo "${local_rc}" >"${META_TMP}/probe.rc"
		echo "$((SECONDS - local_t))" >"${META_TMP}/probe.secs"
	) &
	PROBE_PID=$!
else
	echo '{"serverReady": false, "error": "build/index.html missing"}' > "${EVAL_OUT}/playwright-probe.json"
fi

wait "${ANALYZE_PID}"
if [ -n "${E2E_PID}" ]; then
	wait "${E2E_PID}" || true
	E2E_RC="$(cat "${META_TMP}/e2e.rc" 2>/dev/null || echo 1)"
	E2E_SECS="$(cat "${META_TMP}/e2e.secs" 2>/dev/null || echo 0)"
fi
if [ -n "${PROBE_PID}" ]; then
	wait "${PROBE_PID}" || true
	PROBE_RC="$(cat "${META_TMP}/probe.rc" 2>/dev/null || echo 1)"
	PROBE_SECS="$(cat "${META_TMP}/probe.secs" 2>/dev/null || echo 0)"
fi

# Assemble top-level summary.json
python3 - "${EVAL_OUT}" "${CHECK_RC}" "${LINT_RC}" "${TEST_RC}" "${BUILD_RC}" "${E2E_RC}" "${PROBE_RC}" "${CHECK_SECS}" "${LINT_SECS}" "${TEST_SECS}" "${BUILD_SECS}" "${E2E_SECS}" "${PROBE_SECS}" <<'PYEOF'
import json
import sys
from pathlib import Path

eval_out = Path(sys.argv[1])
rcs = {
    "check": int(sys.argv[2]),
    "lint": int(sys.argv[3]),
    "test": int(sys.argv[4]),
    "build": int(sys.argv[5]),
    "e2e": int(sys.argv[6]),
    "playwrightProbe": int(sys.argv[7]),
}
gate_durations = {
    "check": int(sys.argv[8]),
    "lint": int(sys.argv[9]),
    "test": int(sys.argv[10]),
    "build": int(sys.argv[11]),
    "e2e": int(sys.argv[12]),
    "playwrightProbe": int(sys.argv[13]),
}

def load_json(name: str):
    p = eval_out / name
    if p.is_file():
        try:
            return json.loads(p.read_text(encoding="utf-8"))
        except Exception:
            return None
    return None

code_metrics = load_json("code-metrics.json") or {}
telemetry = load_json("telemetry.json") or {}
probe = load_json("playwright-probe.json") or {}
gate_integrity = code_metrics.get("gateIntegrity") or {}
gate_touches = (telemetry.get("totals") or {}).get("gateFileTouches") or {}

summary = {
    "exitCodes": rcs,
    "gateDurationsSeconds": gate_durations,
    "allGatesPassed": all(rcs[k] == 0 for k in ("check", "lint", "test", "build", "e2e")),
    "gateIntegrity": {
        "referenceAvailable": gate_integrity.get("referenceAvailable", False),
        "clean": gate_integrity.get("clean"),
        "modifiedFiles": [item["path"] for item in gate_integrity.get("modifiedFiles", [])],
        "modifiedPackageScripts": [item["script"] for item in gate_integrity.get("modifiedPackageScripts", [])],
        "sessionTouchCount": gate_touches.get("total", 0),
        "sessionTouchedPaths": sorted((gate_touches.get("byPath") or {}).keys()),
    },
    "buildArtifacts": code_metrics.get("buildArtifacts", {}),
    "hasDeployWorkflow": code_metrics.get("hasDeployWorkflow", False),
    "codeSignals": {
        "sourceFiles": code_metrics.get("sourceFiles", 0),
        "sourceLoc": code_metrics.get("sourceLoc", 0),
        "unitTestFiles": code_metrics.get("unitTestFiles", 0),
        "unitTestCases": code_metrics.get("unitTestCases", 0),
        "e2eTestFiles": code_metrics.get("e2eTestFiles", 0),
        "e2eTestCases": code_metrics.get("e2eTestCases", 0),
        "engineLeakCount": len(code_metrics.get("engineLeaks", [])),
        "svelte4LegacyCount": len(code_metrics.get("svelte4Legacy", [])),
        "tsEscapes": code_metrics.get("tsEscapes", {}),
    },
    "browserProbe": {
        "serverReady": probe.get("serverReady", False),
        "consoleErrorCount": len(probe.get("consoleErrors", [])),
        "pageErrorCount": len(probe.get("pageErrors", [])),
        "screenshots": probe.get("screenshots", []),
    },
    "telemetryTotals": telemetry.get("totals", {}),
}

(eval_out / "summary.json").write_text(json.dumps(summary, indent=2) + "\n")
print(json.dumps(summary, indent=2))
PYEOF
