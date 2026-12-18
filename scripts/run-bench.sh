#!/usr/bin/env bash
# run-bench.sh — Run Space Monopoly benchmark across Milestones 1–5.
#
# Launches a fresh container and fresh Pi session for each milestone,
# mounting the same workspace so each milestone inspects and extends prior work.
# Supports Podman, Docker, and Apple Containers (`container` CLI on macOS).
set -euo pipefail

SCRIPT_PATH="${BASH_SOURCE[0]:-}"
REPO_ROOT=""
if [ -n "$SCRIPT_PATH" ] && [ -f "$SCRIPT_PATH" ]; then
	CANDIDATE_ROOT="$(cd "$(dirname "$SCRIPT_PATH")/.." 2>/dev/null && pwd || true)"
	if [ -n "$CANDIDATE_ROOT" ] \
		&& [ -f "$CANDIDATE_ROOT/BENCH_VERSION" ] \
		&& [ -d "$CANDIDATE_ROOT/starter" ] \
		&& [ -d "$CANDIDATE_ROOT/docs" ] \
		&& [ -f "$CANDIDATE_ROOT/pi-config/AGENTS.md" ] \
		&& [ -f "$CANDIDATE_ROOT/scripts/collect-evidence.sh" ]; then
		REPO_ROOT="$CANDIDATE_ROOT"
	fi
fi

BASE_DIR="${REPO_ROOT:-$(pwd)}"
DEFAULT_BENCH_VERSION="v3"
if [ -n "$REPO_ROOT" ]; then
	BENCH_VERSION="$(tr -d ' \t\r\n' < "$REPO_ROOT/BENCH_VERSION")"
else
	BENCH_VERSION="${BENCH_VERSION:-$DEFAULT_BENCH_VERSION}"
fi
IMAGE="${BENCH_IMAGE:-ghcr.io/xpid-dev/x-space:${BENCH_VERSION}}"
RUNTIME="${BENCH_RUNTIME:-auto}"
PODMAN_NETWORK="${BENCH_PODMAN_NETWORK:-host}"
APPLE_MEMORY="${BENCH_CONTAINER_MEMORY:-4g}"
APPLE_CPUS="${BENCH_CONTAINER_CPUS:-4}"

MODELS_FILE=""
RUN_DIR=""
RUN_NAME=""
PROVIDER=""
MODEL_ID=""
THINKING="high"
FROM_M=1
TO_M=5
ONLY_M=0
# Milestone hang-killer, not a budget: 7200s covers the slowest observed
# milestone (qwen3.8 m5 ~7.2k s incl. gate snapshots); per-test diagnosis
# comes from the test runners themselves. Override per model with --timeout.
TIMEOUT_SECS=7200
FORCE=0
KEEP_WORK=0
EVAL_ONLY=0
CONTINUE_ON_PI_ERROR=0
STRICT=0
FORCE_PULL=0

usage() {
	cat <<EOF
Usage:
  run-bench.sh --models <models.json> (--name <slug> | --run-dir <dir>) [options]

Works both inside a cloned x-space repository and standalone (for example via
curl from raw.githubusercontent.com, seeding starter/docs/scripts from the image).

Required:
  --models <file>       Path to Pi models.json for the model under test
  --name <slug>         Auto-name run dir as runs/<slug>-${BENCH_VERSION}-<image-short-sha>
  --run-dir <dir>       Explicit output directory (alternative to --name)

Options:
  --image <ref>         Container image (default: ghcr.io/xpid-dev/x-space:${BENCH_VERSION})
  --runtime <name>      Container CLI: auto|podman|docker|container (default: auto)
  --pull                Pull latest image tag before starting
  --provider <name>     Provider name in models.json (auto-detected if single)
  --model-id <id>       Model ID in models.json (auto-detected if single)
  --thinking <level>    Thinking level: off|minimal|low|medium|high|xhigh|max (default: high)
  --from <1..5>         Start at milestone N (default: 1)
  --to <1..5>           Stop after milestone N (default: 5)
  --only <1..5>         Run only milestone N
  --timeout <seconds>   Per-milestone timeout in seconds (default: 7200)
  --strict              Fail unless the image revision is pinned, clean, and equal to local HEAD
  --force               Overwrite an existing run directory
  --keep-work           Keep app/.git and build artifacts (skip git-checkin cleanup)
  --continue-on-error   Continue to later milestones even if Pi exits non-zero / times out
  --eval-only           Skip milestones and run evidence collection on --run-dir
  -h, --help            Show this help
EOF
}

while [ $# -gt 0 ]; do
	case "$1" in
		--models) MODELS_FILE="$2"; shift 2 ;;
		--name) RUN_NAME="$2"; shift 2 ;;
		--run-dir) RUN_DIR="$2"; shift 2 ;;
		--image) IMAGE="$2"; shift 2 ;;
		--runtime) RUNTIME="$2"; shift 2 ;;
		--pull) FORCE_PULL=1; shift ;;
		--provider) PROVIDER="$2"; shift 2 ;;
		--model-id) MODEL_ID="$2"; shift 2 ;;
		--thinking) THINKING="$2"; shift 2 ;;
		--from) FROM_M="$2"; shift 2 ;;
		--to) TO_M="$2"; shift 2 ;;
		--only) ONLY_M="$2"; shift 2 ;;
		--timeout) TIMEOUT_SECS="$2"; shift 2 ;;
		--strict) STRICT=1; shift ;;
		--force) FORCE=1; shift ;;
		--keep-work) KEEP_WORK=1; shift ;;
		--continue-on-error) CONTINUE_ON_PI_ERROR=1; shift ;;
		--eval-only) EVAL_ONLY=1; shift ;;
		-h|--help) usage; exit 0 ;;
		*) echo "Unknown option: $1" >&2; usage >&2; exit 2 ;;
	esac
done

# Detect container runtime (podman, docker, or Apple container)
if [ "$RUNTIME" = "auto" ]; then
	if command -v podman >/dev/null 2>&1; then
		RUNTIME="podman"
	elif command -v docker >/dev/null 2>&1; then
		RUNTIME="docker"
	elif command -v container >/dev/null 2>&1; then
		RUNTIME="container"
	else
		echo "Error: no container runtime found (expected podman, docker, or Apple container)." >&2
		exit 1
	fi
fi

case "$RUNTIME" in
	podman|docker|container)
		if ! command -v "$RUNTIME" >/dev/null 2>&1; then
			echo "Error: container runtime '$RUNTIME' is not on PATH." >&2
			exit 1
		fi
		;;
	*)
		echo "Error: unsupported --runtime '$RUNTIME' (use auto, podman, docker, or container)." >&2
		exit 2
		;;
esac

# Validate host prerequisites and required arguments before pulling the image
for req_cmd in python3 git tar; do
	if ! command -v "$req_cmd" >/dev/null 2>&1; then
		echo "Error: required host tool '$req_cmd' is not on PATH." >&2
		exit 1
	fi
done

if [ -z "$RUN_DIR" ] && [ -z "$RUN_NAME" ]; then
	echo "Error: --name or --run-dir is required." >&2
	usage >&2
	exit 2
fi

if [ "$EVAL_ONLY" -eq 0 ] && [ -z "$MODELS_FILE" ]; then
	echo "Error: --models is required unless --eval-only is set." >&2
	usage >&2
	exit 2
fi

if [ -n "$MODELS_FILE" ]; then
	case "$MODELS_FILE" in
		/*) ;;
		*) MODELS_FILE="$(pwd)/${MODELS_FILE}" ;;
	esac
	if [ ! -f "$MODELS_FILE" ]; then
		echo "Error: models file not found: $MODELS_FILE" >&2
		exit 2
	fi
fi

# Runtime-specific run flags
NET_RUN_ARGS=()
EVAL_NET_ARGS=()
if [ "$RUNTIME" = "container" ]; then
	NET_RUN_ARGS+=(--memory "${APPLE_MEMORY}" --cpus "${APPLE_CPUS}")
	EVAL_NET_ARGS+=(--memory "${APPLE_MEMORY}" --cpus "${APPLE_CPUS}")
else
	NET_RUN_ARGS+=(--network="${PODMAN_NETWORK}")
	EVAL_NET_ARGS+=(--network=none)
fi

# Optional web-research tools (pi-config/extensions/web-search.ts, backed by the
# DeepSeek Search/Fetch APIs). Forward DEEPSEEK_API_KEY by reference (-e NAME,
# no value) so the secret never appears in the container argv or process list.
# Unset is fine: the tools stay registered and report "not configured".
WEB_SEARCH_ENV_ARGS=()
if [ -n "${DEEPSEEK_API_KEY:-}" ]; then
	WEB_SEARCH_ENV_ARGS+=(-e DEEPSEEK_API_KEY)
elif [ "$EVAL_ONLY" -eq 0 ]; then
	echo "Note: DEEPSEEK_API_KEY is unset; the agent's web_search/web_fetch research tools will report 'not configured'." >&2
fi

# Pull image if requested or missing locally
image_present() {
	if [ "$RUNTIME" = "container" ]; then
		container image inspect "$IMAGE" </dev/null >/dev/null 2>&1
	else
		"$RUNTIME" image inspect "$IMAGE" </dev/null >/dev/null 2>&1
	fi
}

pull_image() {
	echo "Pulling ${IMAGE} via ${RUNTIME} ..."
	if [ "$RUNTIME" = "container" ]; then
		container image pull "$IMAGE" </dev/null
	else
		"$RUNTIME" pull "$IMAGE" </dev/null
	fi
}

if [ "$FORCE_PULL" -eq 1 ] || ! image_present; then
	pull_image
fi

# Inspect image digest, version, and OCI revision across podman, docker, and Apple container
INSPECT_JSON="$("$RUNTIME" image inspect "$IMAGE" </dev/null)"
INSPECT_PARSED="$(python3 - "$INSPECT_JSON" <<'PYEOF'
import json, sys

data = json.loads(sys.argv[1])
entry = data[0] if isinstance(data, list) and data else data
digest = ""
revision = ""
version = ""

if isinstance(entry, dict):
    # Podman/Docker schema
    digest = entry.get("Id") or entry.get("Digest") or ""
    cfg = entry.get("Config") or {}
    labels = cfg.get("Labels") or {}
    revision = labels.get("org.opencontainers.image.revision") or ""
    version = labels.get("org.opencontainers.image.version") or ""

    # Apple container schema (variants list with config.config.Labels)
    if not digest and isinstance(entry.get("index"), dict):
        digest = entry["index"].get("digest") or ""
    if (not revision or not version) and isinstance(entry.get("variants"), list):
        for v in entry["variants"]:
            v_labels = (((v or {}).get("config") or {}).get("config") or {}).get("Labels") or {}
            if not revision and v_labels.get("org.opencontainers.image.revision"):
                revision = v_labels["org.opencontainers.image.revision"]
                if not digest:
                    digest = (v.get("platform") or {}).get("digest") or ""
            if not version and v_labels.get("org.opencontainers.image.version"):
                version = v_labels["org.opencontainers.image.version"]
            if revision and version:
                break

print(json.dumps({
    "digest": digest or "unknown",
    "revision": revision or "unknown",
    "version": version or "unknown",
}))
PYEOF
)"
IMAGE_DIGEST="$(python3 -c 'import json,sys; print(json.loads(sys.argv[1])["digest"])' "$INSPECT_PARSED")"
IMAGE_REVISION="$(python3 -c 'import json,sys; print(json.loads(sys.argv[1])["revision"])' "$INSPECT_PARSED")"
IMAGE_VERSION="$(python3 -c 'import json,sys; print(json.loads(sys.argv[1])["version"])' "$INSPECT_PARSED")"

# Resolve harness provenance. The container image is the harness: its baked
# org.opencontainers.image.revision label is the code that actually runs, so
# it is the authoritative harnessCommit. The local git checkout (when present)
# is recorded as worktreeCommit for reference, and --strict cross-checks that
# the image was built from exactly that HEAD.
HARNESS_PATHS=(BENCH_VERSION Containerfile docs eval pi-config scripts starter .github/workflows/publish-bench-image.yml)
WORKTREE_COMMIT="unknown"
WORKTREE_COMMIT_SHORT="unknown"
WORKTREE_DIRTY="true"
if [ -n "$REPO_ROOT" ]; then
	WORKTREE_COMMIT="$(git -C "$REPO_ROOT" rev-parse --verify HEAD 2>/dev/null || echo "uncommitted")"
	WORKTREE_COMMIT_SHORT="$(git -C "$REPO_ROOT" rev-parse --short=7 --verify HEAD 2>/dev/null || echo "uncommitted")"
	WORKTREE_DIRTY="false"
	if [ "$WORKTREE_COMMIT" = "uncommitted" ]; then
		WORKTREE_DIRTY="true"
	elif [ -n "$(git -C "$REPO_ROOT" status --porcelain -- "${HARNESS_PATHS[@]}" 2>/dev/null || true)" ]; then
		WORKTREE_DIRTY="true"
	fi
fi

if [ -z "$REPO_ROOT" ] && [ "$IMAGE_VERSION" != "unknown" ]; then
	BENCH_VERSION="$IMAGE_VERSION"
fi

HARNESS_COMMIT="$IMAGE_REVISION"
case "$IMAGE_REVISION" in
	unknown|uncommitted)
		HARNESS_COMMIT_SHORT="$IMAGE_REVISION"
		HARNESS_DIRTY="true"
		;;
	*-dirty)
		HARNESS_COMMIT_SHORT="${IMAGE_REVISION:0:7}"
		HARNESS_DIRTY="true"
		;;
	*)
		HARNESS_COMMIT_SHORT="${IMAGE_REVISION:0:7}"
		HARNESS_DIRTY="false"
		;;
esac

if [ "$EVAL_ONLY" -eq 0 ]; then
	if [ "$HARNESS_DIRTY" = "true" ]; then
		MSG="Image revision (${IMAGE_REVISION}) is unpinned or dirty; provenance cannot be verified."
		if [ "$STRICT" -eq 1 ]; then
			echo "Error (--strict): $MSG" >&2
			exit 2
		fi
		echo "Warning: $MSG" >&2
	fi
	if [ -n "$REPO_ROOT" ]; then
		if [ "$WORKTREE_DIRTY" = "true" ]; then
			MSG="Local harness tree is uncommitted or dirty (HEAD=${WORKTREE_COMMIT_SHORT}); the run executes the image's code (${HARNESS_COMMIT_SHORT}), not the tree."
			if [ "$STRICT" -eq 1 ]; then
				echo "Error (--strict): $MSG Commit harness changes before running." >&2
				exit 2
			fi
			echo "Warning: $MSG" >&2
		fi
		if [ "$IMAGE_REVISION" != "$WORKTREE_COMMIT" ]; then
			MSG="Image revision (${IMAGE_REVISION}) does not match local HEAD (${WORKTREE_COMMIT}); the run will use the image's code. Once CI has built it, pull the image for your commit: --image ghcr.io/xpid-dev/x-space:${BENCH_VERSION}-${WORKTREE_COMMIT_SHORT}"
			if [ "$STRICT" -eq 1 ]; then
				echo "Error (--strict): $MSG" >&2
				exit 2
			fi
			echo "Warning: $MSG" >&2
		fi
	fi
fi

# Resolve run directory path
if [ -z "$RUN_DIR" ] && [ -n "$RUN_NAME" ]; then
	RUN_DIR="${BASE_DIR}/runs/${RUN_NAME}-${BENCH_VERSION}-${HARNESS_COMMIT_SHORT}"
fi
case "$RUN_DIR" in
	/*) ;;
	*) RUN_DIR="${BASE_DIR}/${RUN_DIR}" ;;
esac

if [ "$ONLY_M" -gt 0 ]; then
	FROM_M="$ONLY_M"
	TO_M="$ONLY_M"
fi

# Inspect models.json for provider/model defaults + referenced env vars + mDNS host resolution
ENV_PASS_ARGS=()
ADD_HOST_ARGS=()
EXTRA_HOSTS_LINES=""
if [ -n "$MODELS_FILE" ]; then
	PARSED="$(python3 - "$MODELS_FILE" "$PROVIDER" "$MODEL_ID" <<'PYEOF'
import ipaddress, json, re, socket, sys
from pathlib import Path
from urllib.parse import urlparse

raw_text = Path(sys.argv[1]).read_text(encoding="utf-8")
data = json.loads(raw_text)
req_provider = sys.argv[2]
req_model = sys.argv[3]

providers = data.get("providers") or {}
if not providers:
    sys.exit("Error: models.json has no providers")

if req_provider:
    if req_provider not in providers:
        sys.exit(f"Error: provider '{req_provider}' not in models.json ({list(providers)})")
    provider = req_provider
elif len(providers) == 1:
    provider = next(iter(providers))
else:
    sys.exit(f"Error: multiple providers in models.json; pass --provider ({list(providers)})")

models = providers[provider].get("models") or []
if not models:
    sys.exit(f"Error: provider '{provider}' has no models")

if req_model:
    model_id = req_model
elif len(models) == 1:
    model_id = models[0]["id"]
else:
    sys.exit(f"Error: multiple models under '{provider}'; pass --model-id ({[m['id'] for m in models]})")

env_vars = sorted(set(re.findall(r"\$\{([A-Za-z_][A-Za-z0-9_]*)\}", raw_text)))

# Resolve .local / mDNS hostnames on the host so minimal containers can reach them
add_hosts = []
base_url = providers[provider].get("baseUrl") or ""
host = urlparse(base_url).hostname
if host and host.endswith(".local"):
    try:
        ipaddress.ip_address(host)
    except ValueError:
        try:
            ip = socket.gethostbyname(host)
            add_hosts.append({"host": host, "ip": ip})
        except OSError:
            pass

print(json.dumps({"provider": provider, "modelId": model_id, "envVars": env_vars, "addHosts": add_hosts}))
PYEOF
)"
	PROVIDER="$(python3 -c 'import json,sys; print(json.loads(sys.argv[1])["provider"])' "$PARSED")"
	MODEL_ID="$(python3 -c 'import json,sys; print(json.loads(sys.argv[1])["modelId"])' "$PARSED")"
	while IFS=' ' read -r host ip; do
		[ -z "$host" ] && continue
		if [ "$RUNTIME" != "container" ]; then
			ADD_HOST_ARGS+=(--add-host="${host}:${ip}")
		fi
		EXTRA_HOSTS_LINES+="${ip} ${host}"$'\n'
	done < <(python3 -c 'import json,sys; [print(h["host"], h["ip"]) for h in json.loads(sys.argv[1])["addHosts"]]' "$PARSED")
	while IFS= read -r varname; do
		[ -z "$varname" ] && continue
		if [ -n "${!varname+x}" ]; then
			ENV_PASS_ARGS+=(-e "${varname}=${!varname}")
		elif [ "$varname" = "MODEL_API_KEY" ]; then
			echo "Note: MODEL_API_KEY is unset; passing placeholder 'local' for unauthenticated local servers."
			ENV_PASS_ARGS+=(-e "MODEL_API_KEY=local")
		else
			echo "Warning: models.json references \${${varname}}, which is not set in your environment." >&2
		fi
	done < <(python3 -c 'import json,sys; [print(v) for v in json.loads(sys.argv[1])["envVars"]]' "$PARSED")
fi

# Initialize run directory when starting fresh at Milestone 1
if [ "$EVAL_ONLY" -eq 0 ] && [ "$FROM_M" -eq 1 ]; then
	if [ -d "$RUN_DIR" ] && [ -n "$(ls -A "$RUN_DIR" 2>/dev/null || true)" ]; then
		if [ "$FORCE" -eq 1 ]; then
			rm -rf "$RUN_DIR"
		else
			echo "Error: run directory already exists and is non-empty: $RUN_DIR" >&2
			echo "Use a new --name/--run-dir, --from N to resume, or --force to overwrite." >&2
			exit 2
		fi
	fi

	mkdir -p "$RUN_DIR/app" "$RUN_DIR/sessions" "$RUN_DIR/milestones" "$RUN_DIR/eval"

	# Assemble clean starter workspace from the image, so the run executes
	# exactly the harness code baked into the container (recorded as
	# harnessCommit), never the local working tree.
	"$RUNTIME" run --rm \
		${EVAL_NET_ARGS[@]+"${EVAL_NET_ARGS[@]}"} \
		"${IMAGE}" \
		bash -lc '
			set -euo pipefail
			if [ ! -d /opt/starter ] || [ ! -d /opt/docs ] || [ ! -f /opt/pi-config/AGENTS.md ]; then
				echo "Error: container image does not include baked /opt/starter, /opt/docs, and /opt/pi-config/AGENTS.md." >&2
				echo "Pull the matching image (see docs/VERSIONING.md)." >&2
				exit 1
			fi
			mkdir -p /tmp/seed
			cp -a /opt/starter/. /tmp/seed/
			cp -a /opt/docs /tmp/seed/docs
			cp /opt/pi-config/AGENTS.md /tmp/seed/AGENTS.md
			tar -C /tmp/seed -cf - .
		' </dev/null | tar -C "$RUN_DIR/app" -xf -

	# Initialize isolated git repository inside the run workspace
	git -C "$RUN_DIR/app" init -b main --quiet
	git -C "$RUN_DIR/app" config user.name "Benchmark Agent"
	git -C "$RUN_DIR/app" config user.email "bench@x-space.local"
	git -C "$RUN_DIR/app" config commit.gpgsign false
	git -C "$RUN_DIR/app" add -A
	git -C "$RUN_DIR/app" commit --quiet -m "chore: benchmark starter seed"
	git -C "$RUN_DIR/app" tag seed

	# Write sanitized copy of models.json (redact literal secrets, preserve ${VAR} refs)
	python3 - "$MODELS_FILE" "$RUN_DIR/models.sanitized.json" <<'PYEOF'
import json, sys
from pathlib import Path

data = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
for p in (data.get("providers") or {}).values():
    key = p.get("apiKey")
    if isinstance(key, str) and key and not (key.startswith("${") and key.endswith("}")):
        p["apiKey"] = "[REDACTED]"
    headers = p.get("headers")
    if isinstance(headers, dict):
        for hk, hv in list(headers.items()):
            if any(tok in hk.lower() for tok in ("auth", "key", "token")) and isinstance(hv, str) and not hv.startswith("${"):
                headers[hk] = "[REDACTED]"
Path(sys.argv[2]).write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
PYEOF

	python3 - "$RUN_DIR/meta.json" "$BENCH_VERSION" "$RUNTIME" "$IMAGE" "$IMAGE_DIGEST" "$IMAGE_REVISION" "$HARNESS_COMMIT" "$HARNESS_COMMIT_SHORT" "$HARNESS_DIRTY" "$WORKTREE_COMMIT" "$WORKTREE_COMMIT_SHORT" "$WORKTREE_DIRTY" "$PROVIDER" "$MODEL_ID" "$THINKING" "$TIMEOUT_SECS" <<'PYEOF'
import json, sys
from datetime import datetime, timezone
from pathlib import Path

meta = {
    "benchVersion": sys.argv[2],
    "runtime": sys.argv[3],
    "image": sys.argv[4],
    "imageDigest": sys.argv[5],
    "imageRevision": sys.argv[6],
    # harnessCommit is the container image's baked revision: the harness code
    # that actually ran. worktreeCommit is the local checkout that launched
    # the run (reference only).
    "harnessCommit": sys.argv[7],
    "harnessCommitShort": sys.argv[8],
    "harnessDirty": sys.argv[9] == "true",
    "worktreeCommit": sys.argv[10],
    "worktreeCommitShort": sys.argv[11],
    "worktreeDirty": sys.argv[12] == "true",
    "provider": sys.argv[13],
    "modelId": sys.argv[14],
    "thinkingLevel": sys.argv[15],
    "milestoneTimeoutSeconds": int(sys.argv[16]),
    "startedAt": datetime.now(timezone.utc).isoformat(),
    "completedAt": None,
    "milestones": {},
}
Path(sys.argv[1]).write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")
PYEOF
fi

if [ ! -d "$RUN_DIR/app" ]; then
	echo "Error: $RUN_DIR/app not found. Start from Milestone 1 first." >&2
	exit 1
fi

# Stage models.json in a temporary directory for directory-only bind mounts
# (works across Podman, Docker, and every version of Apple container).
MODELS_MOUNT_DIR=""
cleanup_mounts() {
	if [ -n "$MODELS_MOUNT_DIR" ] && [ -d "$MODELS_MOUNT_DIR" ]; then
		rm -rf "$MODELS_MOUNT_DIR"
	fi
}
trap cleanup_mounts EXIT

if [ -n "$MODELS_FILE" ]; then
	MODELS_MOUNT_DIR="${RUN_DIR}/.models-mount"
	mkdir -p "$MODELS_MOUNT_DIR"
	chmod 0700 "$MODELS_MOUNT_DIR"
	cp "$MODELS_FILE" "${MODELS_MOUNT_DIR}/models.json"
	chmod 0600 "${MODELS_MOUNT_DIR}/models.json"
fi

run_milestone() {
	local m="$1"
	local m_dir="$RUN_DIR/milestones/m${m}"
	mkdir -p "$m_dir"

	echo "================================================================"
	echo "Milestone ${m} | runtime=${RUNTIME} | model=${MODEL_ID} | image=${IMAGE}"
	echo "================================================================"

	local start_epoch end_epoch duration pi_rc
	start_epoch="$(date +%s)"
	pi_rc=0

	# Fresh ephemeral container + fresh Pi session for this milestone
	"$RUNTIME" run --rm \
		${NET_RUN_ARGS[@]+"${NET_RUN_ARGS[@]}"} \
		${ADD_HOST_ARGS[@]+"${ADD_HOST_ARGS[@]}"} \
		${ENV_PASS_ARGS[@]+"${ENV_PASS_ARGS[@]}"} \
		${WEB_SEARCH_ENV_ARGS[@]+"${WEB_SEARCH_ENV_ARGS[@]}"} \
		-e BENCH_MILESTONE="${m}" \
		-e BENCH_PROVIDER="${PROVIDER}" \
		-e BENCH_MODEL_ID="${MODEL_ID}" \
		-e BENCH_THINKING="${THINKING}" \
		-e BENCH_TIMEOUT="${TIMEOUT_SECS}" \
		-e BENCH_EXTRA_HOSTS="${EXTRA_HOSTS_LINES}" \
		-v "${RUN_DIR}/app:/workspace:rw" \
		-v "${MODELS_MOUNT_DIR}:/run/models:ro" \
		-v "${RUN_DIR}/sessions:/sessions:rw" \
		-v "${m_dir}:/milestone-out:rw" \
		"${IMAGE}" \
		bash -lc '
			set -euo pipefail
			export HOME=/tmp/bench-home
			export XDG_CONFIG_HOME=/tmp/bench-home/.config
			export XDG_CACHE_HOME=/tmp/bench-home/.cache
			mkdir -p "$HOME" "$XDG_CONFIG_HOME" "$XDG_CACHE_HOME" /tmp/pi-agent

			if [ -n "${BENCH_EXTRA_HOSTS:-}" ]; then
				printf "%s\n" "$BENCH_EXTRA_HOSTS" >> /etc/hosts 2>/dev/null || true
			fi

			cp -a /opt/pi-config/. /tmp/pi-agent/
			rm -f /tmp/pi-agent/AGENTS.md
			cp /run/models/models.json /tmp/pi-agent/models.json

			# Expose Playwright Chromium for impeccable shot without manual discovery
			if [ -z "${IMPECCABLE_BROWSER:-}" ]; then
				CHROME_BIN="$(ls /ms-playwright/chromium-*/chrome-linux*/chrome 2>/dev/null | head -n 1 || true)"
				if [ -n "$CHROME_BIN" ]; then
					export IMPECCABLE_BROWSER="$CHROME_BIN"
				fi
			fi

			if [ ! -e /workspace/node_modules ]; then
				ln -s /opt/starter-deps/node_modules /workspace/node_modules
			fi

			cd /workspace
			BASE_COMMIT="$(git -C /workspace rev-parse HEAD 2>/dev/null || true)"

			# Clear per-milestone .harness/ outputs before Pi runs while preserving
			# handoff.md so prior milestone flags/logs never bleed into this one.
			rm -f \
				/workspace/.harness/settle-flagged.json \
				/workspace/.harness/completion-flagged.json \
				/workspace/.harness/handoff-flagged.json \
				/workspace/.harness/garden-flagged.json \
				/workspace/.harness/defects-flagged.json \
				/workspace/.harness/boundary.log \
				/workspace/.harness/garden.json \
				/workspace/.harness/verification.log \
				/workspace/.harness/completion-gates.log \
				/workspace/.harness/test-determinism.log

			PI_RC=0
			timeout "${BENCH_TIMEOUT}s" pi \
				--agent-dir /tmp/pi-agent \
				--approve \
				--no-skills --skill /tmp/pi-agent/skills \
				--no-extensions -e builtin:mcp -e /tmp/pi-agent/extensions/loop-guard.ts -e /tmp/pi-agent/extensions/web-search.ts -e /tmp/pi-agent/extensions/verification-loop.ts -e /tmp/pi-agent/extensions/boundary-guard.ts -e /tmp/pi-agent/extensions/milestone-settle.ts \
				--no-prompt-templates --no-themes \
				--session "/sessions/m${BENCH_MILESTONE}.jsonl" \
				--provider "${BENCH_PROVIDER}" \
				--model "${BENCH_MODEL_ID}" \
				--thinking "${BENCH_THINKING}" \
				-p "@/tmp/pi-agent/prompts/m${BENCH_MILESTONE}.md" \
				"Execute Milestone ${BENCH_MILESTONE} now." \
				> /milestone-out/pi-output.log 2>&1 || PI_RC=$?

			echo "${PI_RC}" > /milestone-out/pi-exit-code.txt

			# Surface the milestone-settle flag (if the milestone stopped with
			# unresolved violations) into the milestone bundle for the operator.
			if [ -f /workspace/.harness/settle-flagged.json ]; then
				cp /workspace/.harness/settle-flagged.json /milestone-out/settle-flagged.json || true
			fi

			# Surface boundary flags (shell actions that bypassed the configured
			# project tooling) into the milestone bundle.
			if [ -f /workspace/.harness/boundary.log ]; then
				cp /workspace/.harness/boundary.log /milestone-out/boundary.log || true
			fi

			# Surface the milestone handoff artifact for auditability.
			if [ -f /workspace/.harness/handoff.md ]; then
				cp /workspace/.harness/handoff.md /milestone-out/handoff.md || true
			fi

			# Collect post-milestone rot telemetry (churn, marker delta, metrics)
			# outside the agent settle loop.
			if [ -f /opt/bench-scripts/collect-garden.mjs ]; then
				if [ -n "${BASE_COMMIT}" ]; then
					node /opt/bench-scripts/collect-garden.mjs /workspace /milestone-out/garden.json --base "${BASE_COMMIT}" || true
				else
					node /opt/bench-scripts/collect-garden.mjs /workspace /milestone-out/garden.json || true
				fi
			fi

			# Objective per-milestone evidence: run the probes declared in the
			# policy and bundle their output for the milestone.
			if [ -f /opt/bench-scripts/run-probes.sh ]; then
				bash /opt/bench-scripts/run-probes.sh /workspace /milestone-out/evidence || true
			fi

			# Non-destructive per-milestone verification snapshot. These are
			# last-resort hang-killers, not time budgets: per-test timeouts in the
			# runners provide diagnosis; 600s leaves room for legitimately slow
			# suites on slow hosts. rc=124 in checks.json means hung, not slow.
			CHECK_RC=0; timeout 600s npm run check > /milestone-out/check.log 2>&1 || CHECK_RC=$?
			LINT_RC=0;  timeout 600s npm run lint  > /milestone-out/lint.log  2>&1 || LINT_RC=$?
			TEST_RC=0;  timeout 600s npm test      > /milestone-out/test.log  2>&1 || TEST_RC=$?
			BUILD_RC=0; timeout 600s npm run build > /milestone-out/build.log 2>&1 || BUILD_RC=$?

			cat > /milestone-out/checks.json <<JSON
{
  "milestone": ${BENCH_MILESTONE},
  "piExitCode": ${PI_RC},
  "check": ${CHECK_RC},
  "lint": ${LINT_RC},
  "test": ${TEST_RC},
  "build": ${BUILD_RC}
}
JSON
			exit "${PI_RC}"
		' </dev/null || pi_rc=$?

	end_epoch="$(date +%s)"
	duration="$((end_epoch - start_epoch))"

	# Remove container symlink before host git operations
	if [ -L "$RUN_DIR/app/node_modules" ]; then
		rm -f "$RUN_DIR/app/node_modules"
	fi

	local auto_committed="false"
	local prev_tag="seed"
	if [ "$m" -gt 1 ] && git -C "$RUN_DIR/app" rev-parse --verify "milestone-$((m - 1))" >/dev/null 2>&1; then
		prev_tag="milestone-$((m - 1))"
	fi

	if [ -d "$RUN_DIR/app/.git" ]; then
		if [ -n "$(git -C "$RUN_DIR/app" status --porcelain)" ]; then
			auto_committed="true"
			git -C "$RUN_DIR/app" add -A
			git -C "$RUN_DIR/app" commit --quiet -m "chore(bench): snapshot uncommitted milestone ${m} changes"
		fi
		git -C "$RUN_DIR/app" tag -f "milestone-${m}"
		git -C "$RUN_DIR/app" diff --stat "${prev_tag}..milestone-${m}" > "${m_dir}/diffstat.txt" || true
	fi

	# Record milestone outcome in meta.json
	python3 - "$RUN_DIR/meta.json" "$m" "$pi_rc" "$duration" "$auto_committed" "${m_dir}/checks.json" <<'PYEOF'
import json, sys
from pathlib import Path

meta_path = Path(sys.argv[1])
meta = json.loads(meta_path.read_text(encoding="utf-8"))
m = f"m{sys.argv[2]}"
checks = json.loads(Path(sys.argv[6]).read_text(encoding="utf-8")) if Path(sys.argv[6]).is_file() else {}
meta.setdefault("milestones", {})[m] = {
    "piExitCode": int(sys.argv[3]),
    "durationSeconds": int(sys.argv[4]),
    "autoCommittedDirtyTree": sys.argv[5] == "true",
    "checks": checks,
}
meta_path.write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")
PYEOF

	echo "Milestone ${m} finished in ${duration}s (pi exit=${pi_rc}, autoCommitted=${auto_committed})"
	cat "${m_dir}/checks.json"
	if [ "$pi_rc" -ne 0 ] && [ "$CONTINUE_ON_PI_ERROR" -eq 0 ]; then
		echo "HALT: Milestone ${m} Pi session exited with code ${pi_rc}." >&2
		echo "Inspect ${m_dir}/pi-output.log and ${RUN_DIR}/sessions/m${m}.jsonl." >&2
		echo "Resume later with --from ${m} (or pass --continue-on-error to keep going)." >&2
		return "$pi_rc"
	fi
}

RUN_ABORTED=0
if [ "$EVAL_ONLY" -eq 0 ]; then
	for M in $(seq "$FROM_M" "$TO_M"); do
		if ! run_milestone "$M"; then
			RUN_ABORTED=1
			break
		fi
	done
fi

echo "================================================================"
echo "Collecting deterministic evaluation evidence..."
echo "================================================================"
"$RUNTIME" run --rm \
	${EVAL_NET_ARGS[@]+"${EVAL_NET_ARGS[@]}"} \
	-v "${RUN_DIR}/app:/workspace:rw" \
	-v "${RUN_DIR}/sessions:/sessions:ro" \
	-v "${RUN_DIR}/eval:/eval-out:rw" \
	"${IMAGE}" \
	bash -lc '
		set -euo pipefail
		if [ ! -f /opt/bench-scripts/collect-evidence.sh ]; then
			echo "Error: /opt/bench-scripts/collect-evidence.sh missing in image. Pull the matching image (--pull)." >&2
			exit 1
		fi
		export HOME=/tmp/bench-home
		mkdir -p "$HOME"
		bash /opt/bench-scripts/collect-evidence.sh /workspace /sessions /eval-out
	' </dev/null

# Clean up container symlink
if [ -L "$RUN_DIR/app/node_modules" ]; then
	rm -f "$RUN_DIR/app/node_modules"
fi

# Finalize run directory for clean git check-in (unless --keep-work, partial, or aborted run)
if [ "$KEEP_WORK" -eq 0 ] && [ "$EVAL_ONLY" -eq 0 ] && [ "$TO_M" -eq 5 ] && [ "$RUN_ABORTED" -eq 0 ]; then
	if [ -d "$RUN_DIR/app/.git" ]; then
		git -C "$RUN_DIR/app" bundle create "$RUN_DIR/history.bundle" --all --quiet
		git -C "$RUN_DIR/app" log --stat > "$RUN_DIR/git-log.txt"
		rm -rf "$RUN_DIR/app/.git"
	fi
	rm -rf \
		"$RUN_DIR/app/.harness" \
		"$RUN_DIR/app/node_modules" \
		"$RUN_DIR/app/.svelte-kit" \
		"$RUN_DIR/app/build" \
		"$RUN_DIR/app/test-results" \
		"$RUN_DIR/app/playwright-report"
fi

if [ -f "$RUN_DIR/meta.json" ]; then
	python3 - "$RUN_DIR/meta.json" <<'PYEOF'
import json, sys
from datetime import datetime, timezone
from pathlib import Path

p = Path(sys.argv[1])
meta = json.loads(p.read_text(encoding="utf-8"))
meta["completedAt"] = datetime.now(timezone.utc).isoformat()
p.write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")
PYEOF
fi

echo "================================================================"
echo "Benchmark complete: ${RUN_DIR}"
echo "Summary:            ${RUN_DIR}/eval/summary.json"
echo "Screenshots:        ${RUN_DIR}/eval/screenshots/"
echo "Pi Sessions:        ${RUN_DIR}/sessions/"
echo ""
echo "Next steps:"
if [ -n "$REPO_ROOT" ]; then
	echo "  1. Grade with Antigravity using eval/RUBRIC.md on ${RUN_DIR}"
	echo "  2. Commit results: git add ${RUN_DIR} && git commit"
else
	echo "  1. Grade with Antigravity using eval/RUBRIC.md (https://raw.githubusercontent.com/xpid-dev/x-space/main/eval/RUBRIC.md) on ${RUN_DIR}"
fi
echo "================================================================"
if [ "$RUN_ABORTED" -ne 0 ]; then
	exit 1
fi
