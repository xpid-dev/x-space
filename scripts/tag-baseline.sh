#!/usr/bin/env bash
# tag-baseline.sh — cut an immutable bench/vN baseline tag for x-space.
#
# Launching a benchmark version (docs/VERSIONING.md): BENCH_VERSION already
# reads vN during the development cycle, so launching only adds the annotated
# tag, once. This script refuses to run if the tag already exists — baseline
# tags are never moved, re-tagged, or force-pushed.
set -euo pipefail

usage() {
	cat <<EOF
Usage: scripts/tag-baseline.sh <vN> [--message <text>] [--push]

Cuts the immutable bench/vN baseline tag for the current main checkout.
Refuses when the tag already exists (baseline tags are never moved), when
the working tree is dirty, when HEAD is not main, or when BENCH_VERSION
does not match vN.

Options:
  --message <text>   Annotated tag message (default: "x-space benchmark harness vN")
  --push             Push main and the new tag after creating it
  -h, --help         Show this help
EOF
}

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

TAG=""
MSG=""
PUSH=0
while [ $# -gt 0 ]; do
	case "$1" in
		v[0-9]*)
			if [ -n "$TAG" ]; then
				echo "Error: more than one version given." >&2
				exit 2
			fi
			TAG="$1"
			shift
			;;
		--message) MSG="$2"; shift 2 ;;
		--push) PUSH=1; shift ;;
		-h|--help) usage; exit 0 ;;
		*) echo "Unknown argument: $1" >&2; usage >&2; exit 2 ;;
	esac
done

if [ -z "$TAG" ]; then
	echo "Error: a version argument like v3 is required." >&2
	usage >&2
	exit 2
fi

BENCH_VERSION="$(tr -d ' \t\r\n' < BENCH_VERSION)"
if [ "${TAG#v}" != "${BENCH_VERSION#v}" ]; then
	echo "Error: BENCH_VERSION is ${BENCH_VERSION}, not ${TAG}. Bump BENCH_VERSION and commit it before launching." >&2
	exit 2
fi

BRANCH="$(git rev-parse --abbrev-ref HEAD)"
if [ "$BRANCH" != "main" ]; then
	echo "Error: baseline tags are cut from main (currently on '${BRANCH}')." >&2
	exit 2
fi

if [ -n "$(git status --porcelain)" ]; then
	echo "Error: working tree is dirty; commit or stash before tagging." >&2
	exit 2
fi

TAG_NAME="bench/${TAG}"
if git rev-parse -q --verify "refs/tags/${TAG_NAME}" >/dev/null; then
	echo "Error: tag ${TAG_NAME} already exists at $(git rev-parse --short "${TAG_NAME}^{commit}")." >&2
	echo "Baseline tags are never moved or re-pushed; iterate on main with per-commit images instead." >&2
	exit 2
fi

if [ -z "$MSG" ]; then
	MSG="x-space benchmark harness ${TAG}"
fi

git tag -a "$TAG_NAME" -m "$MSG"
echo "Created ${TAG_NAME} at $(git rev-parse --short HEAD): $(git log -1 --format=%s HEAD)"

if [ "$PUSH" -eq 1 ]; then
	git push origin main "$TAG_NAME"
	echo "Pushed main and ${TAG_NAME}."
else
	echo "Next step: git push origin main ${TAG_NAME}"
fi
