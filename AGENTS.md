# x-space

Pinned, reproducible benchmark container for evaluating LLM coding agents on
frontend milestones (SvelteKit game build). Full layout: `docs/RUNNING.md`,
`docs/RUN-ANATOMY.md`, `docs/VERSIONING.md`.

## Layout

- `Containerfile` — benchmark image (Pi, Svelte MCP, Playwright, impeccable
  engine); everything version-locked at build time
- `pi-config/` — Pi config baked into the image (settings, MCP servers,
  milestone prompts, skills, loop-guard and web-search extensions). Its
  `AGENTS.md` is for the evaluated agent inside the container, not for agents
  working on this repo. The web-search extension reads `DEEPSEEK_API_KEY` from
  the operator environment at runtime (`run-bench.sh` forwards it by reference,
  never in argv) — never bake the key into the image or commit it
- `scripts/run-bench.sh` — drives the container per milestone;
  `scripts/analyze_evidence.py` — telemetry/code metrics
- `runs/<model>-v<bench>-<commit>/` — archived run artifacts (sessions, eval,
  `meta.json`, git history bundle)

## Rules for analyzing runs

Every run under `runs/` is pinned to the exact harness commit and container
image that produced it. The working tree moves; runs do not.

1. Before interpreting any run artifact (sessions, telemetry, eval), read
   `runs/<run>/meta.json` first: `benchVersion`, `harnessCommit`,
   `harnessDirty`.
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
