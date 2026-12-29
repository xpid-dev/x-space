#!/usr/bin/env bash
# verify.sh — run the full verification pipeline with one command.
#
# Usage: npm run verify | npm run verify:fast | bash scripts/verify.sh [--fast]
#
# Runs independent gates concurrently (buffered to per-step logs and printed in
# canonical order with exit codes preserved), stops after the first failing
# phase, and prints a summary table. Phases:
#
#   sync        svelte-kit sync (once up front to avoid .svelte-kit/ races)
#   phase 1     check (svelte-check), lint (biome + eslint), test (vitest) in parallel
#   phase 2     build (static production build + static/version.json)
#   phase 3     e2e (Playwright, port 4173) and screenshot (ephemeral port) in parallel
#               (skipped with --fast)
#
# Exit code: 0 when every gate passes, otherwise 1 (the summary names the
# failing gate(s); each gate's own output is shown above).
set -u

cd "$(dirname "$0")/.." || exit 1

FAST=0
if [ "${1:-}" = "--fast" ]; then
	FAST=1
fi

if [ "$FAST" -eq 1 ]; then
	ALL_STEPS=(check lint test build)
else
	ALL_STEPS=(check lint test build e2e screenshot)
fi

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

run_step() {
	case "$1" in
		check) npx svelte-check --tsconfig ./tsconfig.json --fail-on-warnings ;;
		lint) npm run lint ;;
		test) npm test ;;
		build) npm run build ;;
		e2e) npm run test:e2e ;;
		screenshot) npm run screenshot -- --click '[data-testid="start-match"]' --wait-for '[data-testid="board"]' ;;
		*) return 2 ;;
	esac
}

run_step_bg() {
	local name="$1"
	(
		local start=$SECONDS
		local rc=0
		run_step "$name" >"$TMP_DIR/${name}.log" 2>&1 || rc=$?
		echo "$rc" >"$TMP_DIR/${name}.rc"
		echo "$((SECONDS - start))" >"$TMP_DIR/${name}.secs"
		exit 0
	) &
}

declare -A RESULTS=()
for name in "${ALL_STEPS[@]}"; do
	RESULTS["$name"]="SKIP"
done

failed=()

record_step_result() {
	local name="$1"
	local rc="$2"
	local secs="$3"
	if [ "$rc" -eq 0 ]; then
		RESULTS["$name"]="PASS  (${secs}s)"
	else
		RESULTS["$name"]="FAIL  (${secs}s, exit ${rc})"
		failed+=("$name")
	fi
}

print_summary_and_exit() {
	printf '\n========================================\n'
	printf 'verify summary\n'
	for name in "${ALL_STEPS[@]}"; do
		printf '  %-12s %s\n' "$name" "${RESULTS[$name]}"
	done
	printf '========================================\n'

	if [ "${#failed[@]}" -gt 0 ]; then
		local failed_list
		failed_list="$(IFS=', '; echo "${failed[*]}")"
		printf 'verify: FAILED at "%s" — fix it and rerun `npm run verify%s`.\n' "$failed_list" "$([ "$FAST" -eq 1 ] && echo ':fast' || true)" >&2
		exit 1
	fi

	if [ "$FAST" -eq 1 ]; then
		printf 'verify:fast: all fast gates passed (check, lint, test, build). Run `npm run verify` once before committing.\n'
	else
		printf 'verify: all gates passed. Inspect .impeccable/review/desktop.png, tablet.png, and mobile.png.\n'
	fi
	exit 0
}

# Run svelte-kit sync once before parallel check/lint/test to prevent .svelte-kit/ races.
printf '\n=== verify: check (svelte-kit sync) ===\n\n'
sync_start=$SECONDS
sync_rc=0
npx svelte-kit sync || sync_rc=$?
if [ "$sync_rc" -ne 0 ]; then
	record_step_result "check" "$sync_rc" "$((SECONDS - sync_start))"
	print_summary_and_exit
fi

# Phase 1: check, lint, and test in parallel
pids=()
for name in check lint test; do
	run_step_bg "$name"
	pids+=("$!")
done
for pid in "${pids[@]}"; do
	wait "$pid" || true
done
for name in check lint test; do
	printf '\n=== verify: %s ===\n\n' "$name"
	if [ -f "$TMP_DIR/${name}.log" ]; then
		cat "$TMP_DIR/${name}.log"
	fi
	rc="$(cat "$TMP_DIR/${name}.rc" 2>/dev/null || echo 1)"
	secs="$(cat "$TMP_DIR/${name}.secs" 2>/dev/null || echo 0)"
	record_step_result "$name" "$rc" "$secs"
done

if [ "${#failed[@]}" -gt 0 ]; then
	print_summary_and_exit
fi

# Phase 2: build sequentially (writes .svelte-kit/ and build/)
printf '\n=== verify: build ===\n\n'
build_start=$SECONDS
build_rc=0
run_step build || build_rc=$?
record_step_result "build" "$build_rc" "$((SECONDS - build_start))"

if [ "${#failed[@]}" -gt 0 ] || [ "$FAST" -eq 1 ]; then
	print_summary_and_exit
fi

# Phase 3: e2e (port 4173) and screenshot (ephemeral port) in parallel
pids=()
for name in e2e screenshot; do
	run_step_bg "$name"
	pids+=("$!")
done
for pid in "${pids[@]}"; do
	wait "$pid" || true
done
for name in e2e screenshot; do
	printf '\n=== verify: %s ===\n\n' "$name"
	if [ -f "$TMP_DIR/${name}.log" ]; then
		cat "$TMP_DIR/${name}.log"
	fi
	rc="$(cat "$TMP_DIR/${name}.rc" 2>/dev/null || echo 1)"
	secs="$(cat "$TMP_DIR/${name}.secs" 2>/dev/null || echo 0)"
	record_step_result "$name" "$rc" "$secs"
done

print_summary_and_exit
