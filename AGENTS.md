# x-space

Pinned, reproducible benchmark container for evaluating LLM coding agents on
frontend milestones (SvelteKit game build). Full layout: `docs/RUNNING.md`,
`docs/RUN-ANATOMY.md`, `docs/VERSIONING.md`.

## Layout

- `Containerfile` — benchmark image (Pi, Svelte MCP, LSP servers, Playwright);
  everything version-locked at build time
- `Containerfile.vast` — self-contained `linux/amd64` Vast.ai CUDA 13 image
  (Basalt `v0.12.0` + `hf` CLI + harness + SSH/rsync) for running `.basalt`
  packs on Blackwell `sm_120` GPUs via `scripts/run-vast-suite.py`,
  `scripts/vast-run.py`, and `scripts/run-vast-cost-matrix.py`
  (see `docs/VAST.md`)
- `Containerfile.vast.basalt-main` — variant of `Containerfile.vast` that
  compiles Basalt from `main` (or a specified `BASALT_REF`) for `sm_120`,
  published to `ghcr.io/xpid-dev/x-space-vast:vN-basalt-main-<short-sha>` via
  `.github/workflows/publish-vast-basalt-main-image.yml`
- `pi-config/` — Pi config baked into the image (settings, MCP servers,
  milestone prompts, skills, and harness extensions). Its `AGENTS.md` is for
  the evaluated agent inside the container, not for agents working on this repo
- `scripts/run-bench.sh` — drives the container per milestone;
  `scripts/analyze_evidence.py` — telemetry/code metrics;
  `scripts/tag-baseline.sh` — cuts immutable `bench/vN` launch tags
- `runs/<model>-v<bench>-<commit>/` — archived run artifacts (sessions, eval,
  `meta.json`, git history bundle)

## Rules for iterating and releasing the harness

1. The container image is the harness. Runs execute the image's baked code;
   `meta.json`'s `harnessCommit` is the image revision, not the worktree.
2. Develop on `main`, one improvement per commit. CI publishes an immutable
   `vN-<short-sha>` image per commit; test against it with `--strict`
   (fails unless the image revision is pinned, clean, and equal to local
   HEAD). Never re-tag or force-push a version tag to make a run line up.
3. Test-run results stay uncommitted until they are worth archiving; runs
   that taught nothing get discarded.
4. Launching a baseline is one annotated tag, created once and never moved:
   `scripts/tag-baseline.sh vN`. Full procedure:
   [docs/VERSIONING.md](docs/VERSIONING.md).
5. Harness improvements are project-agnostic across Node/Bun/TS/JS applications,
   while staying intentionally opinionated on the JS/TS toolchain and the
   plan/milestone workflow. The harness ships generic enforcement mechanisms
   plus policy hooks — what to check, which boundaries to enforce, which
   command means "done." Project knowledge (framework conventions, import
   boundaries, lint/warning codes, invariants, docs) lives in a declared policy
   the harness consumes, never hardcoded into harness code. Test for every
   change: "would this still make sense in a Node/Bun/TS/JS repo with no
   Svelte and no game?" If not, it belongs in the policy or the project's docs,
   not the harness.

## Rules for analyzing runs

Every run under `runs/` is pinned to the exact harness commit and container
image that produced it. The working tree moves; runs do not.

1. Before interpreting any run artifact (sessions, telemetry, eval), read
   `runs/<run>/meta.json` first: `benchVersion`, `harnessCommit` (the
   container image's baked revision — the code that actually ran),
   `worktreeCommit`, `harnessDirty`.
2. Never compare working-tree files (`pi-config/prompts/`, `starter/`,
   `Containerfile`, `scripts/`) against run artifacts without checking the
   run's commit. To see what the run actually saw:
   `git show <harnessCommit>:pi-config/prompts/m1.md`.
3. Never compare metrics across different `benchVersion` values — the harness
   itself changed between versions (`docs/VERSIONING.md`).

Failure example: analyzing v1 sessions and concluding "the model never ran
`npm run screenshot`" — that script and the prompt mandating it landed in a
later commit (0292528), after those runs completed. The models were never
given the command.
