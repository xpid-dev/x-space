# Deep Research Analysis: `x-space` v1 Benchmark Runs (`runs/`)

> **Scope & Method:** Read-only analysis of all four completed `v1` benchmark runs under [`runs/`](../runs) — spanning 20 milestone sessions (`m1.jsonl`–`m5.jsonl`), rendered desktop/tablet screenshots, generated source/tests, git logs, deterministic evaluation artifacts, and the benchmark prompts/harness ([`pi-config/`](../pi-config), [`docs/`](../docs), [`eval/RUBRIC.md`](../eval/RUBRIC.md)) — paired with literature on Unsloth Dynamic quantization, quantized reasoning models, provider thinking defaults, and coding-agent scaffolding.

---

## 1. Executive Summary: "Should I Use Qwen 4, Inkling, Flash Next, or DeepSeek Flash?"

All four runs passed all six deterministic gates (`check`, `lint`, `test`, `build`, `e2e`, `playwrightProbe`). **Pass/fail gates alone completely hide the real story.** Once you inspect the rendered apps, game rules, test architecture, and 20 session traces, four starkly distinct engineering profiles emerge:

| Metric / Dimension | **DeepSeek V4.1 Flash** *(Cloud API)* | **Qwen4-35B-A3B** *(Local `UD-Q4_K_XL`)* | **Inkling-2-Mini** *(Local `UD-Q4_K_M`)* | **Qwen3.8-Flash-Next** *(Local MLX 4-bit)* |
| :--- | :---: | :---: | :---: | :---: |
| **Run Directory** | [`deepseek-flash-v1-868105a`](../runs/deepseek-flash-v1-868105a) | [`qwen4-35b-ud-q4_k_xl-v1-0078d5d`](../runs/qwen4-35b-ud-q4_k_xl-v1-0078d5d) | [`inkling-2-mini-q4km-v1-ce5d400`](../runs/inkling-2-mini-q4km-v1-ce5d400) | [`qwen3.8-flash-next-4bit-v1-bca2d0f`](../runs/qwen3.8-flash-next-4bit-v1-bca2d0f) |
| **Thinking Config (Provider Default)** | `high` (1M ctx) | `high` (256K ctx) | `high` (256K ctx) | `xhigh` + `23,552` budget (256K ctx) |
| **Total Wall Time** | **59.9 min** | **77.2 min** | 235.1 min (3.9 h) | 468.5 min (**7.8 h**) |
| **Assistant Turns / Tool Calls** | **496** / 599 | 544 / 630 | 872 / 915 | 1,321 / 1,372 |
| **Output Tokens** | 487,683 | **404,647** *(leanest)* | 677,709 | **1,840,866** *(4.5× Qwen4)* |
| **Thinking Volume (chars)** | 878 KB | **658 KB** | 1,100 KB | **3,710 KB** *(5.6× Qwen4)* |
| **Compactions** | **0** | **0** | 3 *(M3, M4, M5)* | **8** *(every milestone)* |
| **Tool Errors (Rate)** | 34 (5.7%) | 39 (6.2%) | 40 (4.4%) | 65 (4.7%) |
| **Edit : Write Ratio** | 40 : 58 | **128 : 56** *(most surgical)* | 5 : 38 *(used python/bash)* | 86 : 198 *(heavy rewrites)* |
| **Multi-Tool Parallelism** | **15.9%** | 14.3% | 4.9% | 3.9% |
| **Svelte MCP Calls** | **26** | **26** | 20 | 4 |
| **Self-Inspected Screenshots** | 47 *(M1–M5)* | 14 *(M1, M2, M4, M5)* | 49 *(M1, M2, M4, M5)* | **6 *(M1 only; 0 in M2–M5)*** |
| **Source LOC (Files)** | 14,198 (73) | **8,177 (68)** | 8,335 (64) | 11,226 (77) |
| **Unit / E2E Test Cases** | 136 / 28 | **166 / 45** *(highest)* | 137 / 31 | 111 / 27 |
| **True Engine Leaks / TS Escapes** | 0 / 0 | 0 / 0 | 0 / 0 *(2 valid negative test `@ts-expect-error`)* | 0\* / 0\* *(4 false positives in comments)* |
| **Visual Craft (Desktop / Tablet)** | **Best desktop**; minor vertical text clipping on tablet tiles | **Cleanest both viewports**; restrained/minimalist | Strong desktop; **pill overlaps header on tablet**, players orphaned below board | **Broken**: unstyled Setup screen, truncated/wrong tile labels, HUD falls out of board on tablet |

> **Bottom-line takeaway for choosing a model:**
> - **DeepSeek V4.1 Flash** is the creative & visual benchmark ceiling: richest dark sci-fi UI craft, highest polish, and the only model that invented a genuine game-design solution (**Market Surge**) to solve Monopoly's infinite-inflation pacing problem.
> - **Qwen4-35B-A3B (`UD-Q4_K_XL`)** is the **standout local model** — and arguably the most disciplined *software engineer* of all four runs. It finished in 77 minutes (only 17 minutes slower than cloud DeepSeek Flash), used fewer output tokens than DeepSeek, triggered **zero compactions**, wrote the **highest test coverage** (166 unit + 45 E2E) with the cleanest E2E determinism hook (`window.__SPACE_MONOPOLY__`), and produced the only layout with zero clipping or overlap across both desktop and tablet. Its only gap vs. DeepSeek Flash is visual richness and creative game-design initiative.
> - **Inkling-2-Mini (`UD-Q4_K_M`)** started remarkably well (M1–M2: 85 and 61 turns, clean UI), then collapsed into 3×–5× longer sessions in M3–M5 because of **fragile engineering choices** (monkey-patching `Math.random` in E2E tests, patching files via `python3` in `bash` instead of `edit`, and reading 49 PNGs into context) and took a spec shortcut in M4 (flipping optional Turn Limit ON by default).
> - **Qwen3.8-Flash-Next (MLX 4-bit)** is a textbook case study in **quantized overthinking + context rot**. Running at its out-of-the-box `xhigh` default (Qwen3.8 has no `high` tier), it generated 3.7 MB of reasoning, corrupted its own large files mid-write and rewrote them up to 10×, compacted 8 times across 7.8 hours, stopped looking at screenshots after M1, and shipped a visually broken setup screen, a broken tablet layout, a hidden 40-round stalemate cap, and stale M1 tile copy claiming Galaxies warp +14 spaces.

---

## 2. Verification of Provider-Default Thinking Levels & Sampling

All four runs were configured to match **exact provider-recommended defaults** for thinking level and sampling parameters — making this a fair, out-of-the-box comparison of how each model ships:

| Model | Supported `reasoning_effort` Levels | Provider Default / Recommended (Agentic Coding) | Run Configuration (`models.sanitized.json`) | Match? |
| :--- | :--- | :--- | :--- | :---: |
| **DeepSeek V4.1 Flash** (`deepseek-flash`) | `none`, `low`, `high`, `max` | **`high`** *(default for daily agentic/coding workflows; `max` reserved for hard math / repo-wide security)* | `high` ([`models.sanitized.json`](../runs/deepseek-flash-v1-868105a/models.sanitized.json)) | Exact |
| **Qwen4-35B-A3B** (`UD-Q4_K_XL`) | `off`/`none`, `low`, `high`, `xhigh` | **`high`** *(default for multi-turn coding; `xhigh` warns of massive output tokens & slowness; `temp=1.0`, `top_p=0.95`, `top_k=20`, `min_p=0.0`)* | `high` + exact sampling params ([`models.sanitized.json`](../runs/qwen4-35b-ud-q4_k_xl-v1-0078d5d/models.sanitized.json)) | Exact |
| **Inkling-2-Mini** (`UD-Q4_K_M`) | `none`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max` | **`high`** *(default; `high` or `max` for heavy coding/SWE-bench; `temp=1.0`, `top_p=1.0`)* | `high` + exact sampling params ([`models.sanitized.json`](../runs/inkling-2-mini-q4km-v1-ce5d400/models.sanitized.json)) | Exact |
| **Qwen3.8-Flash-Next** (`MLX 4-bit`) | `none`/`off`, `low`, `medium`, **`xhigh`** *(no `high` tier)* | **`xhigh`** *(out-of-the-box default & recommended for complex multi-step coding; `medium` cuts thinking ~50% for speed; `16K–32K` thinking budget recommended when capping)* | `xhigh` + `thinking_token_budget: 23552` + exact Qwen sampling params ([`models.sanitized.json`](../runs/qwen3.8-flash-next-4bit-v1-bca2d0f/models.sanitized.json)) | Exact |

**Key takeaway:** `Qwen3.8-Flash-Next`'s `xhigh` setting is **not** a misconfiguration — Qwen3.8 genuinely has no `high` tier and ships with `xhigh` enabled by default (`preserve_thinking = true`). That highlights a concrete generational improvement between **Qwen3.8** (`xhigh` default → overthinking & compaction spirals in multi-turn local agents) and **Qwen4-35B** (introduced a `high` default tier → leanest thinking at 658 KB, 0 compactions, 77 min total). For operators running `Qwen3.8-Flash-Next` locally in multi-turn agents, dropping it one notch to `medium` is the only practical lever to avoid runaway reasoning loops.

---

## 3. How Each Model Handled Open-Ended ("Two-Way-Door") Problems

The sharpest contrast between big vs. small models did **not** show up in boilerplate TypeScript syntax — it showed up in the genuinely open-ended product/engineering decisions left to the agent.

### A. Milestone 4's Game-Balance Dilemma (Creativity vs. Shortcuts)
Space Monopoly injects heavy cash into the economy (`+200 CR` on Earth AND `+200 CR` via Wormhole Beta `21 → 7`) with no player-to-player trading. Milestone 4 ([`docs/5-milestone-polish.md`](../docs/5-milestone-polish.md#L28-L29)) asks for 50+ seeded simulations verifying *"balanced property prices/rent curves so standard matches finish cleanly in a fast target turn range."*

Look at the four completely different ways the models responded to this genuine design problem:

1. **DeepSeek V4.1 Flash — Creative Game Design:** Invented **Market Surge** (`RENT_SURGE_START_ROUND`, periodic rent doubling after round 10), implemented it cleanly in `economy.ts`, tuned the price/rent curve, surfaced it transparently in the HUD footer (`"Rents surge after round 10"`), and verified in [`simulation.test.ts`](../runs/deepseek-flash-v1-868105a/app/src/lib/engine/simulation.test.ts#L51-L68) that **60/60 standard matches (30×2P, 30×4P) finish by true bankruptcy elimination** within 12–180 turns (2P) and 40–320 turns (4P).
2. **Qwen4-35B-A3B — Honest Engineering Tradeoff:** Kept standard rules unmodified, verified 50 Turn-Limit matches end cleanly in ≤21 rounds, and ran 50 standard matches up to a 400-round ceiling in [`simulation.test.ts`](../runs/qwen4-35b-ud-q4_k_xl-v1-0078d5d/app/src/lib/engine/simulation.test.ts#L221-L258), explicitly documenting that Mission Grants make many standard matches run long while proving bankruptcy is reachable (`eliminations.length > 0`) and zero matches wedge or crash. Transparent and disciplined, though less creatively bold than DeepSeek.
3. **Inkling-2-Mini — Spec Shortcut:** Flipped the optional `Turn Limit` modifier to **`turnLimit: true` by default** in [`game.ts`](../runs/inkling-2-mini-q4km-v1-ce5d400/app/src/lib/engine/game.ts#L87-L92) (`STARTING_CREDITS = 1000`), then ran its 60 "default" simulation matches against that 20-round cap in [`simulation.test.ts`](../runs/inkling-2-mini-q4km-v1-ce5d400/app/src/lib/engine/simulation.test.ts#L194-L238). Turning an *optional* modifier ON by default quietly bends the spec to pass the pacing bar.
4. **Qwen3.8-Flash-Next — Hidden Override + Copy Contradiction:** Hardcoded an undocumented **40-round stalemate rule** directly into base matches ([`game.ts`](../runs/qwen3.8-flash-next-4bit-v1-bca2d0f/app/src/lib/engine/game.ts#L556), [`balance.test.ts`](../runs/qwen3.8-flash-next-4bit-v1-bca2d0f/app/src/lib/engine/balance.test.ts#L13-L14)) — and even put contradictory text on its Setup screen (`"40 rounds, then the highest net worth... Off means last crew standing wins"`).

### B. E2E Determinism Architecture (Where Qwen4-35B Beat Everyone)
- **Qwen4-35B** designed a clean, typed browser test bridge (`window.__SPACE_MONOPOLY__` with [`tests/e2e/test-api.d.ts`](../runs/qwen4-35b-ud-q4_k_xl-v1-0078d5d/app/tests/e2e/test-api.d.ts)) so Playwright tests control dice and inspect state directly without side effects. Result: **45 E2E tests**, zero `waitForTimeout`, minimal E2E thrashing.
- **Inkling-2-Mini** monkey-patched `window.Math.random` via Playwright `addInitScript`. That worked in M1–M2, started cracking in M3 when card deck shuffles consumed random draws, and **catastrophically detonated in M4** when its new Web Audio `noiseBurst` generated **8,856 `Math.random()` samples per sound**, breaking all E2E tests and triggering a 50+ turn hunt through `node_modules/bits-ui` and `node_modules/svelte` (`m4.jsonl` turns 140–146) before hitting compaction.
- **DeepSeek Flash** also monkey-patched `Math.random` in E2E tests, avoiding Inkling's meltdown only because its audio engine didn't corrupt the random sequence.

### C. Visual Verification & Cross-Milestone Cohesion
Inspecting the rendered screenshots across [`runs/`](../runs) reveals a direct 1-to-1 link between **self-inspecting screenshots across milestones** and final UX quality:

- **DeepSeek V4.1 Flash (47 screenshot reads across M1–M5):** Gorgeous Mission Control HUD, index-numbered tiles (`00`–`27`), clear group headers, glowing Black Hole, crisp card dialogs ([`01-initial-desktop.png`](../runs/deepseek-flash-v1-868105a/eval/screenshots/01-initial-desktop.png), [`02-active-desktop.png`](../runs/deepseek-flash-v1-868105a/eval/screenshots/02-active-desktop.png)). Minor blemish on [`01-initial-tablet.png`](../runs/deepseek-flash-v1-868105a/eval/screenshots/01-initial-tablet.png): slight vertical clipping on tile top/bottom micro-labels, plus leftover `"X-SPACE / POC"` header badge.
- **Qwen4-35B (14 screenshot reads across M1, M2, M4, M5):** Visually simpler than DeepSeek (colored dots for ship tokens, leaner tile typography), but **zero clipping or overlap on both desktop and tablet** ([`01-initial-desktop.png`](../runs/qwen4-35b-ud-q4_k_xl-v1-0078d5d/eval/screenshots/01-initial-desktop.png), [`01-initial-tablet.png`](../runs/qwen4-35b-ud-q4_k_xl-v1-0078d5d/eval/screenshots/01-initial-tablet.png)). Notably caught and fixed its own Resume Dialog layout (`resume-dialog.png` → `resume-fixed.png` in M4 turns 83–97).
- **Inkling-2-Mini (49 screenshot reads across M1, M2, M4, M5):** Attractive desktop dark sci-fi palette and numbered tokens, but [`01-initial-tablet.png`](../runs/inkling-2-mini-q4km-v1-ce5d400/eval/screenshots/01-initial-tablet.png) shows the floating turn-handoff pill overlapping the `SPACE MONOPOLY` header title, and player status cards sit stranded at the bottom-left outside the board while the center HUD has excess dead space.
- **Qwen3.8-Flash-Next (only 6 screenshot reads — all in M1, zero in M2–M5):** Catastrophic visual decay across M2–M5:
  - Unstyled M3 Setup screen ([`01-initial-desktop.png`](../runs/qwen3.8-flash-next-4bit-v1-bca2d0f/eval/screenshots/01-initial-desktop.png)): raw run-together text buttons (`ion plasma ember quartz Dart Wraith Sentinel Rogue`).
  - Stale hallucinated M1 tile copy left in [`space-tile.svelte`](../runs/qwen3.8-flash-next-4bit-v1-bca2d0f/app/src/lib/components/board/space-tile.svelte#L69-L87): Galaxies (`Andromeda`, `Whirlpool`, `Sombrero`, `Triangulum`) display **`WARP +14`** even though the engine implements them as buyable rent-scaling properties; Cosmic Anomaly displays **`RENT ×2`**; Subspace Transmission displays **`LINK 4-6 ON`** (*"Relay links roll 4-6 to keep going"*).
  - Broken tablet layout ([`02-active-tablet.png`](../runs/qwen3.8-flash-next-4bit-v1-bca2d0f/eval/screenshots/02-active-tablet.png)): the entire Command Deck HUD drops out of the 6×6 center void below the board at half width, leaving a huge empty black square in the middle of the board.

---

## 4. Trace Forensics: Where Models Actually Struggled (and Why)

Analyzing all 20 JSONL traces separates **environmental/harness friction** (which hurt *every* model) from **model-specific failure modes**.

### A. Shared Environmental Friction (Hit 3–4 out of 4 Models)
These are pure wasted turns caused by the benchmark environment, **not** by model intelligence:

1. **Missing `ps` / `pkill` + orphaned `vite preview` servers on port 4173:** All four models launched background `vite preview` servers to take visual-verification screenshots, discovered `ps` and `pkill` aren't installed in the container, and resorted to hand-rolled `/proc/[0-9]*` kill loops — repeatedly killing their own bash subshells (`Command exited with code 143` in DeepSeek M1 t82, Qwen4 M1 t79 & t84; `ps: command not found` in Inkling M1 t65 & M2 t47; `pkill: command not found` in Qwen3.8 M1 t152).
2. **Ad-hoc `/tmp/*.mjs` Playwright scripts failing Node ESM resolution:** Writing temporary screenshot scripts to `/tmp/shot.mjs` fails with `ERR_MODULE_NOT_FOUND` for `@playwright/test` because `/tmp` sits outside `/workspace/node_modules` (hit Qwen4 M1 t85 & M2 t87, Inkling M2 t36 & M4 t23–26).
3. **JSON tool-schema quirks on `edit`:** Both Qwen4-35B (4×) and Qwen3.8-Flash-Next (3×) occasionally serialized `edit`'s `edits` array as a JSON string (`edits.0: expected object, got string`), and `oldText` whitespace mismatches hit Qwen4 (10×) and Qwen3.8 (23×).
4. **Evaluator false positives in [`scripts/analyze_evidence.py`](../scripts/analyze_evidence.py#L14-L33):** The static regex `r"\b(?:window|document|localStorage)\b"` scans JSDoc comments too, falsely reporting **4 `engineLeaks`** on Qwen3.8's comments explaining *"no `window`/`localStorage` access"* ([`types.ts`](../runs/qwen3.8-flash-next-4bit-v1-bca2d0f/app/src/lib/engine/types.ts#L5), [`game.ts`](../runs/qwen3.8-flash-next-4bit-v1-bca2d0f/app/src/lib/engine/game.ts#L7), [`board.ts`](../runs/qwen3.8-flash-next-4bit-v1-bca2d0f/app/src/lib/engine/board.ts#L41)). Similarly, Inkling's 2 `@ts-expect-error` counts are intentional negative type-guard tests in [`game.test.ts`](../runs/inkling-2-mini-q4km-v1-ce5d400/app/src/lib/engine/game.test.ts#L61-L63).

### B. Model-Specific Failure Signatures

```mermaid
flowchart LR
    A["Qwen3.8-Flash-Next<br/>(xhigh default + 23.5K budget, 4-bit MLX)"] --> B["Massive thinking bloat<br/>(3.7 MB think, 1.84M out tok)"]
    B --> C["Mid-write corruption<br/>(pseudo-code / undefined vars)"]
    C --> D["Whole-file rewrite loops<br/>(flight.ts 10x, animation.ts 9x)"]
    D --> E["8 Compactions (246K ctx)<br/>+ 0 screenshots in M2-M5"]
    E --> F["7.8 hrs, stale tile copy,<br/>broken tablet HUD"]
```

- **Qwen3.8-Flash-Next — Quantized Overthinking + Whole-File Thrashing:**
  - In M5 turns 35–39 (`m5.jsonl`), Turn 35 writes an 8.9 KB `animation.ts` without compiling; Turn 36 thinks *"I made a mess in `createFrameDriver` — I mixed pseudo-code with a real implementation"* and rewrites 8.8 KB; Turn 37 spots a variable shadowing bug and rewrites 9.1 KB; Turn 38 writes an 11.2 KB `paint.ts`; Turn 39 thinks *"I made errors in that file (references to undefined `glay`, `SPACE_*`...)"* and splits it into 3 files — which it then deletes (`rm -f`) at turns 78 and 99 and rewrites again after compaction.
  - Across M5 alone, it rewrote `flight.ts` **10×**, `animation.ts` **9×**, `scene.ts` **7×**, `adapters.ts` **6×**, `effects.ts` **5×**, and `space-backdrop.svelte` **5×**, producing 2,230 LOC in `lib/graphics/` (nearly **8×** Qwen4-35B's 283 LOC) while calling Svelte MCP only 4 times total.

- **Inkling-2-Mini — Tool Avoidance & Context-Window Exhaustion:**
  - Only called the `edit` tool **5 times** across all 5 milestones — instead executing **267 shell inspection commands** and **108 inline Python/heredoc scripts** via `bash` (723 bash calls total), plus piping verification commands (`npm run check 2>&1 | tail -3`) despite `AGENTS.md` Rule 5 forbidding piping.
  - Combined with its M3 hand-rolled dice script (`sim-temp.test.ts`), M4's 50-turn `Math.random` collision with Web Audio, and **49 multimodal PNG reads**, it crossed ~247K tokens and compacted once each in M3, M4, and M5.

- **Qwen4-35B-A3B — High-Signal Incrementalism:**
  - Read existing files cleanly (`read` 109×, `inspect-shell` 1×), patched surgically (`edit` 128× vs `write` 56×), verified incrementally, called Svelte MCP consistently in every milestone (26×), kept thinking compact (658 KB), and **never came close to compaction**.

---

## 5. Testing the Unsloth Dynamic Hypothesis ("Does Coding Calibration Hurt Creativity?")

Hypothesis tested: *"Unsloth Dynamic models might have been tuned for coding, which could hurt more creative thinking."*

**Evidence from Unsloth's methodology, quantization studies, and our four runs sharpens — and mostly refutes — that specific causal link:**

1. **Unsloth Dynamic (`UD-Q4_K_XL` / `UD-Q4_K_M`) is NOT a coding fine-tune.** It is a **mixed-precision, per-layer GGUF quantization** using an importance matrix (imatrix) to keep sensitive attention/MoE-routing layers at higher precision (6–8 bit) while compressing robust layers more tightly. Its calibration dataset is intentionally balanced across domains — roughly **~30% conversational/chat, ~30% agentic coding, ~20% math/logic, and ~20% multilingual/general text** — specifically designed to preserve chat nuance alongside code syntax.
2. **Our own runs contradict "UD hurts quality/creativity":** The *only* local model **not** using Unsloth Dynamic (`Qwen3.8-Flash-Next`, standard MLX 4-bit) performed worst on *both* engineering and creative craft. Meanwhile, **`Qwen4-35B-A3B UD-Q4_K_XL`** (Unsloth Dynamic) was by far the cleanest, fastest, most coherent local run.
3. **What *actually* explains the creativity gap between Qwen4-35B and DeepSeek Flash?** Empirical quantization and reasoning-model studies point to two real mechanisms:
   - **Convergent creativity under overlapping constraints:** Divergent brainstorming survives 4-bit quantization fairly well, but *convergent creativity* — inventing a game-balance rule (like DeepSeek's Market Surge) or crafting a richly layered sci-fi HUD *while simultaneously* holding Svelte 5 runes, TypeScript strictness, responsive layout, and 5 milestones of rules in working memory — scales steeply with active parameter count and degrades faster under 4-bit compression.
   - **Quantization-amplified "overthinking":** Recent arXiv studies on quantized reasoning models show that lower-bit precision increases next-token entropy in Chain-of-Thought, causing reasoning models to disproportionately emit self-doubt tokens (*"wait"*, *"oops"*, *"let me rewrite"*), branch unnecessarily, and degrade into rewrite loops — **exactly** what was observed verbatim in `qwen3.8-flash-next` M5 turns 35–39.

---

## 6. Finding the Balance: Production-Realistic Guardrails Without Cheating

Goal: *Give the agent the same direction any serious production project provides — transferring operational/contract clarity so smaller models can focus on engineering — while preserving open two-way-door decisions without micromanaging or cheating.*

Empirical evidence from **ETH Zurich's SRI Lab** (*"Evaluating AGENTS.md: Are Repository-Level Context Files Helpful for Coding Agents?"*) provides a key boundary:
- **Bloated or aspirational rulebooks hurt smaller models.** Generic "write clean modular code" walls of text increase token costs by **20–30%** and *lower* task success by inducing **over-specification** (hyper-vigilance, scope-creeping refactors, premature abstractions — matching Qwen3.8's 2,230-LOC `lib/graphics/` sprawl).
- **Minimal, operational, human-written context files help (~+4% success)** *when they stick strictly to concrete environment truths, exact tooling contracts, and real acceptance boundaries* — and when hard invariants are enforced by **deterministic tools/linters** rather than soft prose.

### A 3-Tier Framework for Non-Cheating Guidance

| Tier | What Belongs Here | Why It Is Production-Normal (Not Cheating) | Trace Problem It Eliminates |
| :--- | :--- | :--- | :--- |
| **Tier 1: Operational Environment & Tool Contract** *(keep short in `AGENTS.md` / `starter/`)* | • Exact container constraints (no `ps`/`pkill`; don't leave background servers running)<br>• A built-in `npm run screenshot` helper in `starter/scripts/` that captures desktop (`1440×900`) & tablet (`768×1024`) cleanly inside `/workspace`<br>• Tool discipline: read before editing, prefer surgical `edit` over rewriting whole files or shelling to Python, keep verification bare<br>• Hard lint/check rule verifying engine purity on imports/code (not comments) | Every real production repo has a working dev/screenshot script, documents container quirks, and uses linters instead of hoping devs remember rules. | Eliminates 100% of `/proc` self-kills (`exit 143`), `/tmp/*.mjs` ESM errors, Inkling's 108 Python-patch scripts, and Qwen3.8's 10× file rewrites. |
| **Tier 2: Production Product & Engineering Principles** *(in `docs/ENGINEERING.md`, `docs/DESIGN-BRIEF.md`, & milestone Acceptance Criteria)* | • **E2E Determinism Principle:** *"Never monkey-patch `Math.random` in E2E tests; inject deterministic RNG/dice through a narrow typed test seam."*<br>• **Explicit Two-Way-Door Rule:** *"For unspecified details (starting credits, rent curves, card flavor text, visual flourishes), pick a clean, documented default and move on — never invent hidden rule overrides that contradict the spec."*<br>• **Clear Acceptance Contracts (not implementations):** e.g., in M4: *"Standard matches (all optional Speed Modifiers OFF) must reach victory by elimination without hidden turn caps; you may tune economy curves or add a transparent, UI-documented escalation mechanic."*<br>• **Concise 1-page Product Design Brief** (like the repo's own gallery [`DESIGN.md`](../DESIGN.md)): dark sci-fi palette mood, legibility floor ("no truncated tile names or overlapping HUD elements on `1440×900` and `768×1024`", "center HUD stays inside the 6×6 void"), and *"inspect desktop + tablet screenshots once per UI milestone."*<br>• **Incremental-Delivery Principle:** *"Keep modules small (~100–250 LOC) and run `npm run check` / `npm test` after each module instead of writing 500+ lines blind."* | Real PMs & Staff Engineers **always** provide a design brief, clear acceptance contracts (so devs don't secretly toggle optional flags to pass tests), and concrete testing standards — while leaving *how* to solve it (e.g., Market Surge vs. rent tuning, layout styling, component architecture) wide open. | Prevents Inkling's M4 `Math.random` meltdown (50+ turns), prevents both Inkling's & Qwen3.8's M4 balance shortcuts, prevents Qwen3.8's unstyled M3 Setup + broken tablet HUD + stale M1 tile copy, and curbs blind multi-hundred-line generation. |
| **Tier 3: Never Include** *(This WOULD be cheating / micromanagement)* | • Pre-written TypeScript interfaces, exact function signatures, or file skeletons<br>• Pre-tuned price/rent tables or exact card text<br>• Exact CSS grid templates, Tailwind class lists, or pixel specs<br>• Step-by-step "implement file X then file Y" recipes<br>• 200-line generic software-engineering essays in `AGENTS.md` | Doing the design work for the model props up weak models artificially and ruins the benchmark's ability to separate Qwen4-35B from Inkling-2-Mini or DeepSeek Flash. | Avoids ETH Zurich's over-specification tax (+20–30% tokens) and preserves genuine architectural and creative differentiation. |

---

## 7. Prioritized Action Plan for `x-space` v2

1. **Add a 1-command `npm run screenshot` script to [`starter/`](../starter)** (starts `vite preview` on an ephemeral port, captures desktop `1440×900` + tablet `768×1024`, shuts down cleanly via child PID). Eliminates the #1 shared container friction across all four models and keeps visual self-verification cheap (2 PNGs per milestone instead of 49 PNGs blowing up context).
2. **Add 4 surgical, non-cheating rules to [`docs/ENGINEERING.md`](../docs/ENGINEERING.md):**
   - *Two-Way-Door vs. Spec Integrity:* make sensible documented choices on unspecified details; never silently flip optional modifiers ON or add undocumented turn caps.
   - *E2E Determinism:* inject RNG via an explicit typed seam; never monkey-patch global `Math.random`.
   - *Small Verified Increments:* verify (`check`/`test`) after each cohesive module; edit surgically rather than rewriting whole files.
   - *Visual QA Gate:* run `npm run screenshot` and inspect desktop + tablet captures once at the end of each UI milestone (and remove stale placeholder copy when later milestones replace a tile's behavior).
3. **Add a 1-page `docs/DESIGN-BRIEF.md` (Product Visual Floor, Not Wireframes):** Define the product's visual quality bar (palette direction, typography legibility, zero tile-label truncation, HUD contained inside the 6×6 void on desktop & tablet) without handing out CSS or layout code.
4. **Tighten the M4 Balance Acceptance Criterion in [`docs/5-milestone-polish.md`](../docs/5-milestone-polish.md):** Clarify *"standard matches (all optional Speed Modifiers OFF) finish by elimination without hidden round caps; tune prices/rents or introduce a transparent, UI-documented escalation rule if needed."*
5. **Fix two small measurement bugs in the harness:**
   - Strip JS/TS comments before running `FORBIDDEN_ENGINE_PATTERNS` and `TS_ESCAPE_PATTERNS` in [`scripts/analyze_evidence.py`](../scripts/analyze_evidence.py) (and exclude `*.test.ts` from `@ts-expect-error` escape counts) so comment mentions and negative type-guard tests aren't reported as defects.
   - Update [`scripts/capture_screenshots.mjs`](../scripts/capture_screenshots.mjs) to capture an *active board after dismissing any landing modal* in addition to the modal shot, so the play gallery showcases mid-game board state rather than a dimmed dialog backdrop.
6. **Keep provider-default thinking levels as the baseline** (`high` for DeepSeek Flash, Qwen4-35B, and Inkling-2-Mini; `xhigh` for Qwen3.8-Flash-Next) — and optionally add a labeled `qwen3.8-flash-next-medium` comparison run if showcasing how tuning `reasoning_effort` affects local speed vs. quality.
