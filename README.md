# x-space — Space Monopoly LLM & Quantization Benchmark

`x-space` benchmarks LLM coding accuracy and code quality across models and quantizations (for example `Q4_0` vs `Q4_K_M` vs `Q8_0`, or 35B vs 135B) by having the **Pi** coding agent build **Space Monopoly** — a 2–4 player hotseat static SvelteKit 5 SPA — across 5 realistic milestones inside a pinned multi-arch OCI container (`linux/amd64` + `linux/arm64`).

Every model gets the **exact same** container image, starter toolchain shell, Svelte MCP server, engineering & frontend design skills (`impeccable`), loop guard, and 5 milestone prompts — with zero leakage from your host workstation (`~/.pi`, `~/.agents/skills`, or prior runs in `runs/`).

Works with **Podman**, **Docker**, and **Apple Containers** (`container` CLI on macOS Apple Silicon).

---

## How It Works

1. **Published Multi-Arch Container (`ghcr.io/xpid-dev/x-space`):** Built natively on GitHub Actions (`ubuntu-latest` for `amd64` and `ubuntu-24.04-arm` for `arm64`, zero QEMU) from [Containerfile](Containerfile). Pins Node.js 24, `pi` 1.9.0, `@sveltejs/mcp`, Playwright + Chromium, the `impeccable` binary, and `starter/node_modules`, and stamps `org.opencontainers.image.revision` to the exact Git commit SHA.
2. **Minimal Toolchain Shell (`starter/`):** Pre-configures SvelteKit 5 + TypeScript + Tailwind CSS v4 + `shadcn-svelte` (`bits-ui`) + `@sveltejs/adapter-static` + Vitest + Playwright + Biome with **zero game code** (`src/lib/engine/` is empty).
3. **One Fresh Container & Fresh Pi Session per Milestone (`M1` → `M5`):**
   - Each milestone runs in a brand-new ephemeral container and fresh Pi session mounted onto the run's workspace.
   - Just like a real developer receiving the next milestone from a PM, each session must inspect and cleanly extend the code written in earlier milestones.
   - All raw Pi transcripts (`sessions/m1.jsonl`..`m5.jsonl`) are preserved and ready to check into git alongside the generated app so graders can inspect both the code and the model's reasoning.
4. **Deterministic Evidence + Frontier-Model Grading (`eval/RUBRIC.md`):**
   - After Milestone 5, an evaluation container runs `check`, `lint`, `test`, `build`, `test:e2e`, static code analysis, headless Playwright desktop & tablet screenshots, and Pi transcript telemetry into `<run-dir>/eval/`.
   - Point a frontier grading harness (such as Antigravity) at `<run-dir>` with [eval/RUBRIC.md](eval/RUBRIC.md) to produce `eval/grade.json` and `eval/grade.md`, or compare two runs head-to-head.

---

## Quick Start

No repository clone is required — `run-bench.sh` pulls `ghcr.io/xpid-dev/x-space:v1` (`amd64` + `arm64`) automatically and seeds the starter app, docs, and evaluation scripts directly from the container image.

### 1. Configure Your Model (`models.json`)

Fetch the example config directly from GitHub and set your OpenAI-compatible endpoint, exact model ID, context window, and the model's recommended sampling parameters (for example `temperature: 1.0`, `top_p: 0.95`, `top_k: 20` for Qwen thinking models):

```bash
curl -fsSL https://raw.githubusercontent.com/xpid-dev/x-space/main/models.example.json -o models.json
$EDITOR models.json
```

> **Endpoint notes:**
> - On **Linux (Podman/Docker)**, `run-bench.sh` uses `--network=host` by default, so local servers on `127.0.0.1:<port>`, LAN IPs, and `.local` mDNS hostnames all work out of the box.
> - On **macOS (Apple Containers)**, each container runs in its own lightweight micro-VM (no `--network=host`). Use your Mac's LAN IP (or gateway IP) rather than `127.0.0.1` in `baseUrl`; `.local` hostnames are resolved automatically into the container's `/etc/hosts`, and `run-bench.sh` defaults to `--memory 4g --cpus 4`.
> - Never hardcode API keys in `models.json` — use `"apiKey": "${MODEL_API_KEY}"` and export `MODEL_API_KEY` in your shell (`run-bench.sh` forwards any `${VAR}` referenced in `models.json` and scrubs literal keys from `models.sanitized.json`).

### 2. Run the Benchmark (Milestones 1–5)

**Copy/paste one-liner (no clone needed):**

```bash
curl -fsSL https://raw.githubusercontent.com/xpid-dev/x-space/main/scripts/run-bench.sh \
  | bash -s -- --models ./models.json --name qwen4-35b-q4km
```

`--name qwen4-35b-q4km` labels this benchmark run: the script auto-names the output directory `runs/qwen4-35b-q4km-<bench-version>-<short-sha>/`. Pick a unique slug per model/quantization so different runs don't overwrite each other (or pass `--run-dir <dir>` for an explicit output path).

Or download `run-bench.sh` once if you plan to run several models/quants or resume milestones:

```bash
curl -fsSLO https://raw.githubusercontent.com/xpid-dev/x-space/main/scripts/run-bench.sh
chmod +x run-bench.sh
./run-bench.sh --models ./models.json --name qwen4-35b-q4km
```

> **Pinning a baseline:** Replace `/main/` in the `raw.githubusercontent.com` URL with a tag such as `/bench/v1/`, or pass `--image ghcr.io/xpid-dev/x-space:v1-<short-sha>`.
>
> **From a cloned repo:** Run `./scripts/run-bench.sh --models ./qwen4-35b-q4km.models.json --name qwen4-35b-q4km --strict` to verify that the local repo `HEAD` matches the container image's `org.opencontainers.image.revision`.

Useful options:
- `--name <slug>`: label for this run; output directory defaults to `./runs/<slug>-<bench-version>-<short-sha>` (alternative to `--run-dir`).
- `--runtime <auto|podman|docker|container>`: select container CLI (default: `auto`, detects `podman` → `docker` → Apple `container`).
- `--image <ref>`: override the container image (e.g., pin `ghcr.io/xpid-dev/x-space:v1-<short-sha>`).
- `--pull`: pull the latest image tag before starting.
- `--run-dir <dir>`: explicit output directory instead of `--name <slug>` (default: `./runs/<slug>-<bench-version>-<short-sha>`).
- `--strict`: fail closed if a cloned harness working tree is dirty or mismatched with the image revision, or if a standalone image has no pinned revision label.
- `--provider <name>` / `--model-id <id>`: required only if your `models.json` defines multiple providers or models.
- `--thinking <level>`: Pi thinking level (`off|minimal|low|medium|high|xhigh|max`, default: `high`).
- `--timeout <seconds>`: per-milestone hard timeout (default: `3600`s / 60 min).
- `--from <N>` / `--to <N>` / `--only <N>`: resume or run a subset of milestones.
- `--keep-work`: keep `app/.git` and `build/` instead of finalizing for git check-in.
- `--eval-only`: re-run deterministic evidence collection on an existing run directory.

### 3. Grade & Compare Runs

If you ran standalone without cloning the repo, grab the grading rubric first:

```bash
curl -fsSLO https://raw.githubusercontent.com/xpid-dev/x-space/main/eval/RUBRIC.md
```

Then point Antigravity (or your preferred frontier judge harness) at a completed run:

> Grade `runs/qwen4-35b-q4km-v1-<sha>` using `RUBRIC.md` (or `eval/RUBRIC.md`) and write `eval/grade.json` and `eval/grade.md`.

Or compare two quants side by side:

> Compare `runs/qwen4-35b-q4_0-v1-<sha>` and `runs/qwen4-35b-q4_k_m-v1-<sha>` using `eval/RUBRIC.md`, inspecting their code, screenshots, evidence bundles, and Pi session transcripts.

### 4. Check the Run into Git (Optional, Cloned Repo)

Finalized runs strip `.git`, `node_modules`, and `build` from `app/` (while preserving the full commit history in `history.bundle` and `git-log.txt`), so you can check a run straight in:

```bash
git add runs/qwen4-35b-q4km-v1-<sha>
git commit -m "bench(runs): record qwen4-35b-q4km-v1-<sha> run"
```

### 5. Publish the Play Gallery (GitHub Pages)

Every checked-in run can be built into a playable static site and published at `https://xpid-dev.github.io/x-space/` — a landing page of all runs (screenshot, model, date, gate chips) with a **Play** link into each game.

**One-time setup:** in the repo's **Settings → Pages**, set **Source** to **GitHub Actions**.

After that it is automatic: any push to `main` touching `runs/**` (or a manual *Run workflow*) triggers [deploy-gallery.yml](.github/workflows/deploy-gallery.yml), which:

1. builds every `runs/*/app` with `npm ci` + `vite build` under `BASE_PATH=/<repo>/runs/<run-id>` (the starter already uses `@sveltejs/adapter-static` with a `404.html` fallback, so each game works as a static subdirectory),
2. generates the landing page from each run's `meta.json` + `eval/summary.json`,
3. deploys the combined site to GitHub Pages.

To preview the whole gallery locally:

```bash
node scripts/build-gallery.mjs          # builds all runs into _site/
cd _site && python3 -m http.server 8080 # open http://localhost:8080
```

Flags: `--only <run-id>` (repeatable) builds a subset, `--index-only` regenerates just the landing page, `--strict` fails when any run fails to build. CI is lenient by default: a run that fails to build gets a "build failed" badge instead of blocking the whole gallery.

---

## Versioning & Tagging a Benchmark Baseline

Every run is traceable back to the exact harness commit and container image that produced it:

1. **Tag a baseline commit** whenever you finalize a benchmark version (matching [BENCH_VERSION](BENCH_VERSION)):
   ```bash
   git tag -a bench/v1 -m "x-space benchmark harness v1"
   git push origin main --tags
   ```
2. **Automatic multi-arch GHCR publish:** Pushing `main` or a `bench/*` / `v*` tag triggers [.github/workflows/publish-bench-image.yml](.github/workflows/publish-bench-image.yml), which builds `linux/amd64` and `linux/arm64` natively, merges them, and publishes:
   - `ghcr.io/xpid-dev/x-space:v1`
   - `ghcr.io/xpid-dev/x-space:v1-<short-sha>`
   - `ghcr.io/xpid-dev/x-space:latest`
   - OCI label `org.opencontainers.image.revision=<40-char HEAD SHA>`
3. **Bumping to a new benchmark version (e.g. `v2`):** When you change `Containerfile`, `starter/`, `docs/`, or `pi-config/` and want a new baseline:
   ```bash
   echo "v2" > BENCH_VERSION
   git add BENCH_VERSION && git commit -m "chore(bench): bump benchmark version to v2"
   git tag -a bench/v2 -m "x-space benchmark harness v2"
   git push origin main --tags
   ```
4. **Traceability on every run:** Running with `--name <slug> --strict` names the output `runs/<slug>-<BENCH_VERSION>-<short-sha>`, verifies `org.opencontainers.image.revision == HEAD`, and records `harnessCommit`, `imageRevision`, and `imageDigest` in both `meta.json` and `eval/grade.json`. To inspect the exact codebase any past run used, run `git checkout <harnessCommit>` (or `git checkout bench/v1`).

---

## Run Directory Structure

```text
runs/<model-name>-<bench-version>-<short-sha>/
├── meta.json               # Runtime, image tag + digest + OCI revision, harnessCommit, model ID, timings
├── models.sanitized.json   # Redacted copy of models.json (exact sampling/context settings)
├── git-log.txt             # Commit history written by the model across Milestones 1–5
├── history.bundle          # Full git bundle of all commits & milestone tags
├── app/                    # Final SvelteKit SPA source tree (plain tracked files)
├── milestones/m1..m5/      # Per-milestone Pi logs, check/lint/test/build exit codes, diffstats
├── sessions/m1..m5.jsonl   # Full Pi transcripts (reasoning + tool calls + results)
└── eval/
    ├── summary.json        # Combined deterministic gate, code-signal, browser & telemetry summary
    ├── code-metrics.json   # LOC, engine purity, Svelte 4 legacy checks, TS escapes, test counts
    ├── telemetry.json      # Turns, tool calls, Svelte MCP & impeccable usage, compactions, max gaps, tokens
    ├── playwright-probe.json
    ├── logs/               # Raw check/lint/test/build/e2e logs
    ├── screenshots/        # Desktop (1440×900) & tablet (768×1024) rendered captures
    ├── grade.json          # Produced by frontier grader (RUBRIC.md)
    └── grade.md            # Produced by frontier grader (RUBRIC.md)
```

---

## Repository Layout

- [BENCH_VERSION](BENCH_VERSION) — pinned benchmark container version (`v1`).
- [Containerfile](Containerfile) — multi-arch (`amd64` + `arm64`) OCI image definition.
- [.github/workflows/publish-bench-image.yml](.github/workflows/publish-bench-image.yml) — native `amd64` + `arm64` GHCR build, manifest merge, and per-arch smoke tests.
- [.github/workflows/deploy-gallery.yml](.github/workflows/deploy-gallery.yml) — builds every `runs/*/app` and deploys the play gallery to GitHub Pages.
- [starter/](starter/) — minimal SvelteKit 5 + Tailwind + `shadcn-svelte` + Vitest + Playwright shell.
- [docs/](docs/) — Space Monopoly overview, 5 milestone specs, and [ENGINEERING.md](docs/ENGINEERING.md).
- [pi-config/](pi-config/) — isolated Pi settings, Svelte MCP config, vendored `engineering` + `impeccable` skills, `loop-guard.ts`, `AGENTS.md`, and milestone prompts (`m1.md`..`m5.md`).
- [scripts/](scripts/) — `run-bench.sh`, `collect-evidence.sh`, `analyze_evidence.py`, `capture_screenshots.mjs`, `build-gallery.mjs`.
- [eval/RUBRIC.md](eval/RUBRIC.md) — 100-point grading rubric for Antigravity / frontier judge models.
