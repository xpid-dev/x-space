#!/usr/bin/env bash
# verify.sh — run the full verification pipeline with one command.
#
# Usage: npm run verify | npm run verify:fast | bash scripts/verify.sh [--fast]
#
# Runs each gate bare (output inherited, exit codes preserved), stops at the
# first failure, and prints a summary table. Gates, in order:
#
#   check       svelte-kit sync && svelte-check
#   lint        biome check
#   test        vitest run (unit suites)
#   build       static production build (+ static/version.json)
#   e2e         Playwright against the built preview (skipped with --fast)
#   screenshot  desktop + tablet + mobile captures (skipped with --fast)
#
# Exit code: 0 when every gate passes, otherwise 1 (the summary names the
# failing gate; that gate's own output has already been shown above).
set -u

cd "$(dirname "$0")/.." || exit 1

FAST=0
if [ "${1:-}" = "--fast" ]; then
	FAST=1
fi

if [ "$FAST" -eq 1 ]; then
	STEP_NAMES=(check lint test build)
else
	STEP_NAMES=(check lint test build e2e screenshot)
fi

run_step() {
	case "$1" in
		check) npm run check ;;
		lint) npm run lint ;;
		test) npm test ;;
		build) npm run build ;;
		e2e) npm run test:e2e ;;
		screenshot) npm run screenshot ;;
		*) return 2 ;;
	esac
}

names=()
results=()
failed=""

for name in "${STEP_NAMES[@]}"; do
	names+=("$name")
	if [ -n "$failed" ]; then
		results+=("SKIP")
		continue
	fi
	printf '\n=== verify: %s ===\n\n' "$name"
	start=$SECONDS
	if run_step "$name"; then
		results+=("PASS  ($((SECONDS - start))s)")
	else
		rc=$?
		results+=("FAIL  ($((SECONDS - start))s, exit $rc)")
		failed="$name"
	fi
done

printf '\n========================================\n'
printf 'verify summary\n'
for i in "${!names[@]}"; do
	printf '  %-12s %s\n' "${names[$i]}" "${results[$i]}"
done
printf '========================================\n'

if [ -n "$failed" ]; then
	printf 'verify: FAILED at "%s" — fix it and rerun `npm run verify%s`.\n' "$failed" "$([ "$FAST" -eq 1 ] && echo ':fast' || true)" >&2
	exit 1
fi

if [ "$FAST" -eq 1 ]; then
	printf 'verify:fast: all fast gates passed (check, lint, test, build). Run `npm run verify` once before committing.\n'
else
	printf 'verify: all gates passed. Inspect .impeccable/review/desktop.png, tablet.png, and mobile.png.\n'
fi
