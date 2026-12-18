#!/usr/bin/env bash
# run-probes.sh — run the project's declared evidence probes and bundle results.
#
# Usage: run-probes.sh <workspace> <out-dir>
#
# Reads the project-supplied policy (<workspace>/harness-policy.json), top-level
# `probes` section, and runs each declared probe command. The harness supplies
# the mechanism (run -> log -> bundle); which probes run is project
# configuration (docs/HARNESS-POLICY.md). Probe commands receive:
#
#   HARNESS_WORKSPACE   absolute workspace path
#   HARNESS_PROBE_OUT   this probe's artifact directory (pre-created)
#
# Per probe: combined output -> <out-dir>/logs/<name>.log; exit code and
# duration recorded in <out-dir>/probes.json; declared `artifacts` (relative
# workspace paths, files or directories) copied into the probe's artifact dir.
#
# Exit code: 0 when every probe exited 0 (or no probes are declared — the
# mechanism disables itself), otherwise 1.
set -uo pipefail

WORKSPACE="${1:-}"
OUT_DIR="${2:-}"
if [ -z "$WORKSPACE" ] || [ -z "$OUT_DIR" ]; then
	echo "Usage: run-probes.sh <workspace> <out-dir>" >&2
	exit 2
fi
if [ ! -d "$WORKSPACE" ]; then
	echo "run-probes: workspace not found: ${WORKSPACE}" >&2
	exit 2
fi
WORKSPACE="$(cd "$WORKSPACE" && pwd)"
mkdir -p "$OUT_DIR"
OUT_DIR="$(cd "$OUT_DIR" && pwd)"
POLICY="${WORKSPACE}/harness-policy.json"

if [ ! -f "$POLICY" ]; then
	echo "run-probes: no policy at ${POLICY} — evidence probes disabled."
	exit 0
fi

# Extract probes as TSV rows: name, command, timeout, artifacts (comma-separated).
# Names are sanitized for use as file names; commands must be single-line.
PROBES_TSV="$(python3 - "$POLICY" <<'PYEOF'
import json, re, sys
from pathlib import Path

def safe_name(value: str) -> str:
	cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", value.strip()).strip("._-")
	return cleaned or "probe"

try:
	policy = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
except Exception as err:  # noqa: BLE001 - report any parse failure uniformly
	print(f"invalid policy: {err}", file=sys.stderr)
	sys.exit(1)

section = policy.get("probes")
if not isinstance(section, list):
	sys.exit(0)
probes = section

rows = []
for probe in probes:
	if not isinstance(probe, dict):
		continue
	name = str(probe.get("name") or "").strip()
	command = str(probe.get("command") or "").strip()
	if not name or not command:
		print("skipping probe without name/command", file=sys.stderr)
		continue
	try:
		timeout = int(probe.get("timeoutSeconds") or 300)
	except (TypeError, ValueError):
		timeout = 300
	artifacts = probe.get("artifacts")
	if not isinstance(artifacts, list):
		artifacts = []
	artifacts = [str(a) for a in artifacts if isinstance(a, str) and a.strip()]
	command = command.replace("\t", " ").replace("\n", " ").replace("\r", " ")
	rows.append("\t".join([safe_name(name), command, str(timeout), ",".join(artifacts)]))

print("\n".join(rows))
PYEOF
)" || {
	echo "run-probes: could not parse ${POLICY}" >&2
	exit 1
}

if [ -z "$PROBES_TSV" ]; then
	echo "run-probes: no probes declared — nothing to collect."
	exit 0
fi

mkdir -p "${OUT_DIR}/logs"
RESULTS=()
SUMMARY_RC=0

while IFS=$'\t' read -r name command timeout artifacts; do
	[ -z "$name" ] && continue
	probe_out="${OUT_DIR}/artifacts/${name}"
	mkdir -p "$probe_out"
	log_file="${OUT_DIR}/logs/${name}.log"
	echo "run-probes: ${name} ..."
	start=$SECONDS
	rc=0
	(
		cd "$WORKSPACE"
		HARNESS_WORKSPACE="$WORKSPACE" HARNESS_PROBE_OUT="$probe_out" \
			timeout "${timeout}s" bash -lc "$command"
	) >"$log_file" 2>&1 || rc=$?
	duration=$((SECONDS - start))
	echo "run-probes: ${name} exit=${rc} (${duration}s)"

	if [ -n "$artifacts" ]; then
		IFS=',' read -ra artifact_list <<< "$artifacts"
		for artifact in "${artifact_list[@]}"; do
			[ -z "$artifact" ] && continue
			source_path="${WORKSPACE}/${artifact}"
			if [ -e "$source_path" ]; then
				mkdir -p "${probe_out}/$(dirname "$artifact")"
				cp -a "$source_path" "${probe_out}/${artifact}" 2>/dev/null || true
			else
				echo "run-probes: ${name}: declared artifact not found: ${artifact}" >&2
			fi
		done
	fi

	RESULTS+=("${name}|${rc}|${duration}")
	if [ "$rc" -ne 0 ]; then
		SUMMARY_RC=1
	fi
done <<< "$PROBES_TSV"

# Assemble probes.json from the collected rows.
python3 - "$OUT_DIR" ${RESULTS[@]+"${RESULTS[@]}"} <<'PYEOF'
import json, sys
from pathlib import Path

out_dir = Path(sys.argv[1])
probes = []
for row in sys.argv[2:]:
	name, exit_code, duration = row.rsplit("|", 2)
	probes.append({"name": name, "exitCode": int(exit_code), "durationSeconds": int(duration)})
(out_dir / "probes.json").write_text(json.dumps({"probes": probes}, indent=2) + "\n", encoding="utf-8")
PYEOF

exit "$SUMMARY_RC"