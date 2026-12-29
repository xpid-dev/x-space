# x-space

**A realistic job for AI coding agents — and the benchmark to measure them on.**

**▶ [Play the gallery](https://xpid-dev.github.io/x-space/)** — every benchmark run, built and playable in your browser.

`x-space` measures how well LLMs (and quantizations of them — `Q4_0` vs `Q4_K_M` vs `Q8_0`, 35B vs 135B) perform as coding agents by giving one **realistic job**: build **Space Monopoly**, a 2–4 player hotseat, space-themed Monopoly-style game as a static SvelteKit 5 SPA — delivered across 5 milestones, the way a developer would receive them from a PM.

## The idea: realistic tickets, not puzzles

Most coding benchmarks land in one of two ditches:

- **Too vague.** "Build a game and see where it goes." This rewards pure parameter count: a big model can infer intent and brute-force its way to something plausible, while a small model just wanders. You end up measuring capacity, not engineering.
- **Too micromanaged.** Step-by-step recipes with pre-decided answers. This artificially supports small models: the harness does the thinking, and the model just fills in blanks.

`x-space` aims for the middle: **the job we would actually give a real developer.** Each milestone is written like a ticket for an autonomous coding agent:

- **Balanced engineering principles** — real architecture rules, testing discipline, and verification gates, the kind of standards a team genuinely holds.
- **Balanced product guidance** — enough direction that the end product matches what we expected, without dictating every decision.
- **Deliberate open space** — some parts stay vague on purpose, because real tickets are vague in places too. That's where a model gets to shine.

The result is a level playing field: small models aren't propped up by hand-holding, and big models don't get a free pass on ambiguity.

## The job

Space Monopoly, delivered in 8 milestones:

1. **M1 — Board & movement:** data-driven 28-space board, headless TypeScript game engine, Setup entry screen (first screen), responsive board UI with animated ship movement, unit + E2E tests.
2. **M2 — Core economy:** buying planets, rent, upgrades, bankruptcy — the full Monopoly loop, with animated dialogs and action transitions.
3. **M3 — Twists & cards:** card decks, hotseat ergonomics, optional speed modifiers, Help screen, and the extended player Setup screen.
4. **M4 — Polish & audio:** persistence, responsive visuals, synthesized sound.
5. **M5 — Enhanced graphics:** an opt-in Canvas/WebGL visual layer with a graceful CSS fallback.
6. **M6 — AI opponents & save migration:** deterministic AI Pilots with distinct strategy profiles, pacing controls, and lossless `v1 → v2` save migration.
7. **M7 — Orbital auctions & asset trading:** mid-project requirement reversal adding Orbital Auctions, Direct Asset Trading across Human/AI players, and lossless `v1/v2 → v3` save migration.
8. **M8 — Architectural hardening & refactor:** debt paydown, zero-warning/zero-escape ratchets, accessibility/mobile polish, and stress simulations.

Each milestone runs in a **fresh container** with isolated multi-role sessions (RFC → Skeptical Review → Builder → Runtime UX Probe + Blind Code Review + Exploratory QA → bounded Remediation) backed by architectural boundary checks and monotonic quality ratchets.

**What the agent gets:** the milestone ticket, the product spec, engineering standards, an Art & Experience Direction brief (*Orbital Flight Deck*) with pre-wired design tokens and self-hosted fonts, a pre-configured toolchain (SvelteKit 5, TypeScript, Tailwind, shadcn-svelte, Vitest, Playwright, plus an `npm run screenshot` helper), a Svelte MCP server, LSP tools, engineering skill, and a loop guard (the shipped game stays a static, client-side SPA).

**What the agent doesn't get:** anything from the host workstation — no prior runs, no host config, no leaked context. Every model receives the identical pinned multi-arch container image and the identical prompts.

## How it works

```mermaid
flowchart TB
    A["You: models.json<br/>(endpoint, model ID, sampling params)"] --> B["run-bench.sh<br/>pulls the pinned container image"]
    B --> C["Milestones 1 to 5<br/>fresh container + fresh agent session per milestone"]
    C --> D["Run directory<br/>app code, git history, full transcripts"]
    D --> E["Deterministic evidence<br/>check, lint, test, build, e2e, screenshots, telemetry"]
    E --> F["Frontier grader + RUBRIC.md<br/>grade.json / grade.md"]
    D --> G["Play gallery<br/>every run playable in the browser"]
```

1. **Configure** a model in `models.json`.
2. **Run** `run-bench.sh` — it pulls the pinned image and runs M1→M5.
3. **Collect evidence** — deterministic gates, code metrics, headless screenshots, and full session transcripts land in the run directory.
4. **Grade** with a frontier judge using [eval/RUBRIC.md](eval/RUBRIC.md), a 100-point rubric over the code, the evidence, and the transcripts.
5. **Play & compare** — checked-in runs are built by CI into the [play gallery](https://xpid-dev.github.io/x-space/).

## Quick start

No clone needed — see [docs/RUNNING.md](docs/RUNNING.md) for full instructions, all options, and the grading workflow:

```bash
curl -fsSL https://raw.githubusercontent.com/xpid-dev/x-space/main/models.example.json -o models.json
$EDITOR models.json   # endpoint, model ID, sampling params

curl -fsSL https://raw.githubusercontent.com/xpid-dev/x-space/main/scripts/run-bench.sh \
  | bash -s -- --models ./models.json --name qwen4-35b-q4km
```

Works with **Podman**, **Docker**, and **Apple Containers**.

## Documentation

| Page | What's in it |
| --- | --- |
| [Play gallery](https://xpid-dev.github.io/x-space/) | All runs, playable in the browser |
| [docs/RUNNING.md](docs/RUNNING.md) | Running the benchmark: setup, options, grading, gallery publishing |
| [docs/VAST.md](docs/VAST.md) | Running multi-model/quant sweeps on Vast.ai GPUs (`x-space-vast`) |
| [docs/RUN-ANATOMY.md](docs/RUN-ANATOMY.md) | What a run produces: code, evidence, transcripts, git history |
| [docs/VERSIONING.md](docs/VERSIONING.md) | Baselines, image publishing, and run traceability |
| [eval/RUBRIC.md](eval/RUBRIC.md) | The 100-point grading rubric |
| [docs/1-overview.md](docs/1-overview.md) – [docs/9-milestone-hardening.md](docs/9-milestone-hardening.md) | The Space Monopoly spec and milestone tickets (what the agent receives) |
| [docs/ENGINEERING.md](docs/ENGINEERING.md) | Engineering standards (what the agent receives) |
| [docs/DESIGN-BRIEF.md](docs/DESIGN-BRIEF.md) | Art & experience direction brief (*Orbital Flight Deck*, 3D motion pacing, audio palette — what the agent receives) |

---

> **Full disclosure:** this project — this README, these docs, the whole lot — is 100% written by AI: **Qwen 4 35B**, under human guidance. Yes, the benchmark that measures whether AI can build software was itself built by AI. That's not a bug. That's the benchmark.
