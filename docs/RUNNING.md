# Running the Benchmark

How to run `x-space` end to end: configure a model, run the eight milestones,
grade the run, and publish it to the play gallery.

- **Play gallery:** <https://xpid-dev.github.io/x-space/>
- **Grading rubric:** [eval/RUBRIC.md](../eval/RUBRIC.md)
- **What a run produces:** [RUN-ANATOMY.md](RUN-ANATOMY.md)
- **Baselines & traceability:** [VERSIONING.md](VERSIONING.md)
- **Vast.ai GPU sweeps:** [VAST.md](VAST.md)

---

## The container (`ghcr.io/xpid-dev/x-space`)

Every model gets the **exact same** environment: a pinned multi-arch OCI
container image (`linux/amd64` + `linux/arm64`) built natively on GitHub
Actions from [Containerfile](../Containerfile). It pins Node.js 24, `pi`
1.10.0, `@sveltejs/mcp`, LSP servers, Playwright + Chromium, and
`starter/node_modules`, and stamps `org.opencontainers.image.revision` to the
exact Git commit SHA.

Inside the image:

- **Minimal Toolchain Shell (`starter/`):** Pre-configured SvelteKit 5 +
  TypeScript + Tailwind CSS v4 + `shadcn-svelte` (`bits-ui`) +
  `@sveltejs/adapter-static` + Vitest + Playwright + Biome with **zero game
  code** (`src/lib/engine/` is empty).
- **Isolated Pi configuration (`pi-config/`):** settings, Svelte MCP config,
  concise `engineering` skill, harness extensions
  (`loop-guard.ts`, `bash-guard.ts`, `lsp.ts`, `verification-loop.ts`,
  `boundary-guard.ts`, `milestone-settle.ts`, `role-guard.ts`, `subagent.ts`),
  role prompts
  (`roles/`), `AGENTS.md`, and the eight milestone prompts (`m1.md`..`m8.md`)
  — with zero leakage from your host workstation (`~/.pi`, `~/.agents/skills`,
  or prior runs in `runs/`).

Works with **Podman**, **Docker**, and **Apple Containers** (`container` CLI
on macOS Apple Silicon).

---

## Quick Start

No repository clone is required — `run-bench.sh` pulls
`ghcr.io/xpid-dev/x-space:v2` (`amd64` + `arm64`) automatically and seeds the
starter app, docs, and evaluation scripts directly from the container image.

### 1. Configure Your Model (`models.json`)

Fetch the example config directly from GitHub and set your OpenAI-compatible
endpoint, exact model ID, context window, and the model's recommended sampling
parameters (for example `temperature: 1.0`, `top_p: 0.95`, `top_k: 20` for
Qwen thinking models):

```bash
curl -fsSL https://raw.githubusercontent.com/xpid-dev/x-space/main/models.example.json -o models.json
$EDITOR models.json
```

> **Uniform budget & compaction contract:**
> - Set **`contextWindow: 262144`** (256K) and **`maxTokens: 32768`** (32K)
>   uniformly across every evaluated model (including 1M-context cloud APIs
>   such as DeepSeek) so every model faces the exact same context envelope and
>   compaction point. Never set `contextWindow` higher than a local server's
>   actual KV-cache size.
> - [pi-config/settings.json](../pi-config/settings.json) explicitly pins
>   `compaction.reserveTokens: 40960` (`maxTokens` + 8K single-turn headroom),
>   `compaction.keepRecentTokens: 24576`, and `thinkingBudgets` (`high: 24576`,
>   leaving 8K for final output). This triggers compaction at `221,184` tokens
>   (~84% of 256K) so `prompt + max_tokens` never overflows `262,144`.
> - For OpenAI-compatible backends that support an explicit numeric thinking
>   cap, set it to **`24576`** (e.g., `samplingParams.thinking_token_budget` on
>   MLX/Splash or `--reasoning-budget 24576` on `llama-server`). For APIs that
>   only expose effort tiers (such as DeepSeek V4.1), rely on
>   `reasoning_effort` + `maxTokens: 32768` and omit unsupported budget fields.

> **Endpoint notes:**
> - On **Linux (Podman/Docker)**, `run-bench.sh` uses `--network=host` by
>   default, so local servers on `127.0.0.1:<port>`, LAN IPs, and `.local`
>   mDNS hostnames all work out of the box.
> - On **macOS (Apple Containers)**, each container runs in its own
>   lightweight micro-VM (no `--network=host`). Use your Mac's LAN IP (or
>   gateway IP) rather than `127.0.0.1` in `baseUrl`; `.local` hostnames are
>   resolved automatically into the container's `/etc/hosts`, and
>   `run-bench.sh` defaults to `--memory 4g --cpus 4`.
> - Never hardcode API keys in `models.json` — use `"apiKey":
>   "${MODEL_API_KEY}"` and export `MODEL_API_KEY` in your shell
>   (`run-bench.sh` forwards any `${VAR}` referenced in `models.json` and
>   scrubs literal keys from `models.sanitized.json`).

### 2. Run the Benchmark (Milestones 1–8)

**Copy/paste one-liner (no clone needed):**

```bash
curl -fsSL https://raw.githubusercontent.com/xpid-dev/x-space/main/scripts/run-bench.sh \
  | bash -s -- --models ./models.json --name qwen4-35b-q4km
```

`--name qwen4-35b-q4km` labels this benchmark run: the script auto-names the
output directory `runs/qwen4-35b-q4km-<bench-version>-<short-sha>/`. Pick a
unique slug per model/quantization so different runs don't overwrite each
other (or pass `--run-dir <dir>` for an explicit output path).
`<short-sha>` is the container image's baked revision — the commit whose
code actually ran.

Or download `run-bench.sh` once if you plan to run several models/quants or
resume milestones:

```bash
curl -fsSLO https://raw.githubusercontent.com/xpid-dev/x-space/main/scripts/run-bench.sh
chmod +x run-bench.sh
./run-bench.sh --models ./models.json --name qwen4-35b-q4km
```

> **Pinning a baseline or a dev commit:** Pass the immutable per-commit tag,
> e.g. `--image ghcr.io/xpid-dev/x-space:v3-<short-sha>` (see
> [VERSIONING.md](VERSIONING.md)), or replace `/main/` in the
> `raw.githubusercontent.com` URL with a tag such as `/bench/v2/` (or
> `/bench/v1/` for the original baseline).
>
> **From a cloned repo:** Run `./scripts/run-bench.sh --models ./qwen4-35b-q4km.models.json --name qwen4-35b-q4km --strict`
> to verify that the local repo `HEAD` matches the container image's
> `org.opencontainers.image.revision`. Runs always execute the image's baked
> code, never the working tree.

Useful options:
- `--name <slug>`: label for this run; output directory defaults to
  `./runs/<slug>-<bench-version>-<short-sha>` (alternative to `--run-dir`).
- `--runtime <auto|podman|docker|container>`: select container CLI (default:
  `auto`, detects `podman` → `docker` → Apple `container`).
- `--image <ref>`: override the container image (e.g., pin
  `ghcr.io/xpid-dev/x-space:v2-<short-sha>`).
- `--pull`: pull the latest image tag before starting.
- `--run-dir <dir>`: explicit output directory instead of `--name <slug>`
  (default: `./runs/<slug>-<bench-version>-<short-sha>`).
- `--strict`: fail closed unless the image revision is pinned, clean, and
  equal to local HEAD (standalone runs: pinned and clean).
- `--provider <name>` / `--model-id <id>`: required only if your
  `models.json` defines multiple providers or models.
- `--thinking <level>`: Pi thinking level
  (`off|minimal|low|medium|high|xhigh|max`, default: `high`).
- `--timeout <seconds>`: per-milestone hard timeout (default: `7200`s / 120 min).
- `--skip-roles`: run Builder sessions only (skip RFC, RFC review, blind code
  review, exploratory QA, and remediation rounds).
- `--from <N>` / `--to <N>` / `--only <N>`: resume or run a subset of milestones (`1..8`).
- `--keep-work`: keep `app/.git` and `build/` instead of finalizing for git
  check-in.
- `--eval-only`: re-run deterministic evidence collection on an existing run
  directory.

Each milestone runs in a brand-new ephemeral container with fresh Pi sessions
(including RFC, skeptical review, Builder, blind code review, exploratory QA,
and bounded remediation rounds when enabled by `harness-policy.json`). Just
like a real team picking up the next ticket, each milestone inspects and
cleanly extends earlier work while monotonic ratchets and `defects.json`
prevent regressions. All raw Pi transcripts (`sessions/m1*.jsonl`..`m8*.jsonl`)
are preserved alongside the generated app.

### Free local E2E against a LAN/local model server

Use `scripts/run-local-e2e.py` to validate the full harness locally against an
OpenAI-compatible endpoint (for example a LAN omlx/Splash/llama-server model)
without renting cloud instances. Copy `.env.example` to `.env.local`
(gitignored) and set the endpoint and exact served model id:

```bash
cp .env.example .env.local
$EDITOR .env.local
./scripts/run-local-e2e.py --check
./scripts/run-local-e2e.py --name qwen4-35b-oq5e-local --only 1 --skip-roles
```

The runner generates a uniform-budget `models.json` (`contextWindow: 262144`,
`maxTokens: 32768`, Qwen sampling defaults) from `.env.local` or flags,
preflights `/models` and a minimal chat completion from both the host and the
benchmark container, verifies `contextWindow` does not exceed the server's
`max_model_len`, and then invokes `scripts/run-bench.sh` with `--strict` and
the immutable `v4-<short-sha>` image for local `HEAD` (pulling the image if
needed). Omit `--only 1 --skip-roles` for a full M1–M8 run. Unrecognized options
are forwarded to `run-bench.sh`, and `--models <file>` can reuse an existing
single-model config. Do not put literal API keys in `.env.local`; use
`LOCAL_MODEL_API_KEY` and the runner keeps it out of the generated config and
container argv.

---

## Grade & Compare Runs

If you ran standalone without cloning the repo, grab the grading rubric first:

```bash
curl -fsSLO https://raw.githubusercontent.com/xpid-dev/x-space/main/eval/RUBRIC.md
```

Then point Antigravity (or your preferred frontier judge harness) at a
completed run:

> Grade `runs/qwen4-35b-q4km-v2-<sha>` using `RUBRIC.md` (or `eval/RUBRIC.md`)
> and write `eval/grade.json` and `eval/grade.md`.

Or compare two quants side by side:

> Compare `runs/qwen4-35b-q4_0-v2-<sha>` and `runs/qwen4-35b-q4_k_m-v2-<sha>`
> using `eval/RUBRIC.md`, inspecting their code, screenshots, evidence
> bundles, and Pi session transcripts.

---

## Package and Publish the Run Evidence

Finalized runs strip `.git`, `node_modules`, and `build` from `app/` (while
preserving the full commit history in `history.bundle` and `git-log.txt`).
Package the raw evidence before publishing or checking in the run:

```bash
python3 scripts/package_run_artifacts.py \
  --run runs/qwen4-35b-q4km-v2-<sha> \
  --output-dir artifacts/dist
scripts/publish_run_artifacts.sh \
  --run runs/qwen4-35b-q4km-v2-<sha> \
  --release <existing-tag> \
  --output-dir artifacts/dist
```

Raw transcripts, milestone logs, evaluation logs, and history bundles are
ignored by Git. Commit only the source and metadata needed by the gallery and
grading workflow. See [ARTIFACTS.md](ARTIFACTS.md) for bundle contents,
checksums, security review, and the manual publishing workflow.

---

## Publish the Play Gallery (GitHub Pages)

Every checked-in run can be built into a playable static site and published at
<https://xpid-dev.github.io/x-space/> — a landing page of all runs
(screenshot, model, date, gate chips) with a **Play** link into each game.

**One-time setup:** in the repo's **Settings → Pages**, set **Source** to
**GitHub Actions**.

After that it is automatic: any push to `main` touching `runs/**` (or a manual
*Run workflow*) triggers
[deploy-gallery.yml](../.github/workflows/deploy-gallery.yml), which:

1. builds every `runs/*/app` with `npm ci` + `vite build` under
   `BASE_PATH=/<repo>/runs/<run-id>` (the starter already uses
   `@sveltejs/adapter-static` with a `404.html` fallback, so each game works
   as a static subdirectory),
2. generates the landing page from each run's `meta.json` + `eval/summary.json`,
3. deploys the combined site to GitHub Pages.

To preview the whole gallery locally:

```bash
node scripts/build-gallery.mjs          # builds all runs into _site/
cd _site && python3 -m http.server 8080 # open http://localhost:8080
```

Flags: `--only <run-id>` (repeatable) builds a subset, `--index-only`
regenerates just the landing page, `--strict` fails when any run fails to
build. CI is lenient by default: a run that fails to build gets a "build
failed" badge instead of blocking the whole gallery.
