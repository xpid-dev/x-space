#!/usr/bin/env bash
# Package one run and upload its evidence archive to an existing GitHub release.
set -euo pipefail

SCRIPT_PATH="${BASH_SOURCE[0]:-}"
REPO_ROOT="$(cd "$(dirname "$SCRIPT_PATH")/.." && pwd)"
RUN=""
RELEASE=""
OUTPUT_DIR=""
INCLUDE_APP=0

usage() {
	cat <<'EOF'
Usage: publish_run_artifacts.sh --run RUN_DIR --release TAG --output-dir DIR [--include-app]

The release tag must already exist. The output directory must be new or empty.
GH_TOKEN (or GitHub CLI authentication) is used for the upload; no token is
passed as a command-line argument.
EOF
}

while [ "$#" -gt 0 ]; do
	case "$1" in
		--run) RUN="$2"; shift 2 ;;
		--release) RELEASE="$2"; shift 2 ;;
		--output-dir) OUTPUT_DIR="$2"; shift 2 ;;
		--include-app) INCLUDE_APP=1; shift ;;
		-h|--help) usage; exit 0 ;;
		*) printf 'Unknown option: %s\n' "$1" >&2; usage >&2; exit 2 ;;
	esac
done

if [ -z "$RUN" ] || [ -z "$RELEASE" ] || [ -z "$OUTPUT_DIR" ]; then
	usage >&2
	exit 2
fi
if ! command -v gh >/dev/null 2>&1; then
	printf 'error: GitHub CLI (gh) is required\n' >&2
	exit 2
fi

# Fail before spending time packaging if the release or authentication is bad.
gh release view "$RELEASE" >/dev/null

include_app_args=()
if [ "$INCLUDE_APP" -eq 1 ]; then
	include_app_args=(--include-app)
fi
python3 "$REPO_ROOT/scripts/package_run_artifacts.py" \
	--run "$RUN" --output-dir "$OUTPUT_DIR" "${include_app_args[@]}"

asset="$(python3 - "$OUTPUT_DIR/manifest.json" <<'PY'
import json
import sys
from pathlib import Path
manifest = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
assets = manifest.get("assets", [])
if len(assets) != 1:
    raise SystemExit("expected exactly one packaged asset")
print(assets[0]["archive"])
PY
)"

gh release upload "$RELEASE" "$OUTPUT_DIR/$asset" "$OUTPUT_DIR/$asset.sha256"
printf 'Published %s to release %s\n' "$asset" "$RELEASE"
