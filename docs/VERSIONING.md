# Versioning & Tagging a Benchmark Baseline

Every run is traceable back to the exact container image that produced it.
The image's baked `org.opencontainers.image.revision` label is the
authoritative harness commit: it is the code that actually runs. For how to
run a benchmark, see [RUNNING.md](RUNNING.md).

## Image tags

Every push to `main` (and every `bench/*` / `v*` tag) triggers
[.github/workflows/publish-bench-image.yml](../.github/workflows/publish-bench-image.yml),
which builds `linux/amd64` and `linux/arm64` natively, merges them, and
publishes:

- `ghcr.io/xpid-dev/x-space:<BENCH_VERSION>` (moving alias, e.g. `v3`)
- `ghcr.io/xpid-dev/x-space:<BENCH_VERSION>-<short-sha>` (immutable, one per commit)
- `ghcr.io/xpid-dev/x-space:latest` (moving alias)
- OCI label `org.opencontainers.image.revision=<40-char commit SHA>`

**Identity lives in the immutable `-<short-sha>` tags and the recorded
digest.** The moving aliases (`:v3`, `:latest`) are convenience pointers
that change on every push, and nothing depends on them staying still,
because every run records the exact revision and digest it consumed. Never
re-tag or force-push a version tag to make a run line up; the per-commit
tags already pin every step.

## Iterating on a benchmark version (e.g. building v3)

`BENCH_VERSION` is bumped to `vN` at the *start* of a development cycle, so
dev commits already publish `vN-<short-sha>` images. The loop is:

1. Commit one improvement to `main` (prompts, guidance, starter, scripts).
2. CI publishes `ghcr.io/xpid-dev/x-space:v3-<short-sha>` for that commit.
3. Test-run against it, e.g.
   ```bash
   ./scripts/run-bench.sh --models <models.json> --name <slug> --strict \
     --image ghcr.io/xpid-dev/x-space:v3-<short-sha>
   ```
   `--strict` fails unless the image revision is pinned, clean, and equal to
   your local HEAD, so a stale image can never silently masquerade as the
   commit under test. Runs always execute the image's baked code — never the
   working tree.
4. Test-run results stay uncommitted until you decide to archive them.
   Discard runs that didn't teach you anything; history accumulates instead
   of being overwritten.
5. Repeat. Each step is a new commit and a new immutable image tag.

Optionally, for a candidate worth a full model sweep before launch, cut an
annotated release-candidate tag (`git tag -a bench/v3-rc1 -m "..."`). RC
tags are new tags, never moved.

## Launching a benchmark version

When the accumulated changes are a meaningful improvement, launch the
baseline. Because `BENCH_VERSION` already reads `vN`, launching only adds
the tag — use the guarded script, which refuses to run if the tag already
exists, the working tree is dirty, HEAD is not `main`, or `BENCH_VERSION`
does not match:

```bash
scripts/tag-baseline.sh v3 --push
```

(The manual equivalent: `git tag -a bench/v3 -m "x-space benchmark harness
v3" && git push origin main --tags`.)

The `bench/v3` tag is created once and never moved; baseline tags are never
re-tagged or force-pushed. To reproduce the baseline later:
`git checkout bench/v3`, or pull `ghcr.io/xpid-dev/x-space:v3-<short-sha>`
for the exact commit it names.

## Traceability on every run

> **One-time migration:** raw evidence was removed from Git history and moved
> to release assets. Commit IDs changed; see [MIGRATION.md](MIGRATION.md) before
> using legacy commit references or inspecting old runs.

Running with `--name <slug>` names the output
`runs/<slug>-<BENCH_VERSION>-<short-sha>` where `<short-sha>` is the
image's revision. `meta.json` records:

- `harnessCommit` / `harnessCommitShort` / `harnessDirty` — the container
  image's baked revision: the harness code that actually ran.
- `worktreeCommit` / `worktreeCommitShort` / `worktreeDirty` — the local
  checkout that launched the run (reference only).
- `image`, `imageDigest`, `imageRevision` — the exact image consumed.

To inspect the exact codebase any past run used:
`git show <harnessCommit>:pi-config/prompts/m1.md` or
`git checkout <harnessCommit>` (or `bench/v1` / `bench/v2` for baselines).
`eval/grade.json` copies the same provenance fields.

## Baseline History
- **`bench/v1`:** Initial Space Monopoly benchmark harness and four baseline runs (`runs/*-v1-*`); the deep research analysis of those runs is preserved in git history (commit `34f87d2`).
- **`bench/v2`:** Explicit Pi thinking budgets and overflow-safe compaction (`reserveTokens: 40960`), starter `npm run screenshot` helper, concise [DESIGN-BRIEF.md](DESIGN-BRIEF.md), clarified standard-match balance & E2E determinism standards, comment-safe static analyzer, unobstructed `03-board-*.png` captures, and Pi pinned to 1.10.0.
- **`bench/v3`:** Multi-role RFC/skeptical-review/blind-code-review/exploratory-QA/remediation loop, monotonic quality ratchets, permanent defect regression registry, interactive runtime UX prober, activity-based idle watchdog, and five baseline runs (`runs/*-v3-99efe4d`) pinned to commit `99efe4d`.
- **v4 (in development):** Iterating on `main` with per-commit `v4-<short-sha>` images (see "Iterating" above); focuses on shell hang protection, cross-milestone blocker carry-over, policy-driven UX probe flows, eval probe accuracy, and tighter efficiency/ratchet enforcement. The `bench/v4` tag lands at launch.
