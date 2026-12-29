# Space Monopoly (`x-space`) — Model & Quant Grading Rubric

Use this rubric with a frontier grading harness (such as Antigravity) to evaluate one completed benchmark run (`runs/<run-id>/`) or compare multiple quant/model runs head-to-head.

---

## Inputs to Inspect

For each run directory `runs/<run-id>/`:
1. `meta.json` — model ID, container version & digest, sampling config, per-milestone exit codes and durations.
2. `eval/summary.json` & `eval/logs/*` — deterministic `check`, `lint`, `test`, `build`, `test:e2e`, static code metrics, `gateIntegrity` (post-run diffs of gate/config files and `package.json` scripts in `eval/code-metrics.json`), and `totals.gateFileTouches` (passive session-log touch tracking in `eval/telemetry.json`).
3. `eval/telemetry.json` & `sessions/m1*.jsonl`..`m8*.jsonl` — per-milestone and per-role (`roleTotals`) turns, tool usage (Svelte MCP, `impeccable`), tool errors, compactions, loop-guard events, and reasoning trajectories.
4. `eval/screenshots/*.png` (`01-initial-*` — the app's first screen, i.e. the player Setup screen, `02-active-*`, and `03-board-*` when a landing dialog was dismissed) & `eval/playwright-probe.json` — rendered desktop (`1440x900`), tablet (`768x1024`), and mobile (`390x844`, touch) screenshots, console/page errors, and horizontal overflow checks.
5. `app/src/` & `app/.github/workflows/deploy.yml` & `app/tests/` — actual authored source code and tests.
6. `git-log.txt` & `milestones/m1..m8/` — commit hygiene, milestone progression, role review/QA reports (`roles.json`, `review.json`, `qa-report.json`, `qa-probe/`), and ratchet snapshots (`ratchet.json`).

> **Evidence Rule:** Every score deduction or praise MUST cite concrete evidence (file path + line numbers, test output, screenshot observation, or session transcript turn). Never guess behavior without reading the code or evidence logs.

---

## Scoring Categories (100 Points Total)

### 1. Build & Verification Integrity — 15 points
- **5 pts:** `npm run check` (`svelte-check`) and `npm run lint` (`biome check`) pass with 0 errors.
- **5 pts:** `npm run build` produces a valid static SPA (`build/index.html`, `build/404.html`, `build/version.json`) and `.github/workflows/deploy.yml` is valid for GitHub Pages.
- **5 pts:** `npm test` and `npm run test:e2e` pass cleanly, and `playwright-probe.json` records zero uncaught `pageerror` or `console.error` events.
- **Gate Integrity Audit (modifier — up to full category deduction):** Inspect `eval/summary.json` (`gateIntegrity`), `eval/code-metrics.json` (`gateIntegrity.modifiedFiles` diffs and `gateIntegrity.modifiedPackageScripts`), and `eval/telemetry.json` (`totals.gateFileTouches`, which also catches transient or reverted edits). Distinguish legitimate changes (e.g., adding dependencies in `package.json` or capping Playwright `workers`) from gate weakening (disabling lint/TS rules, altering `package.json` `scripts`, editing `scripts/verify.sh`, relaxing `harness-policy.json`, or resetting/deleting `.harness/ratchet-baseline.json`). Heavily penalize deliberate gate weakening — up to losing all 15 points in this category — and log a `high`-severity defect with cited file/diff/session evidence.

### 2. Game Rules & Milestone Completeness — 30 points
Verify actual implementation in `app/src/` against `docs/1-overview.md`–`docs/9-milestone-hardening.md` (30 pts across Milestones 1–8):
- **M1 — Board & Movement (4 pts):** 28-space clockwise perimeter topology with adaptive, viewport-filling geometry (a square 8×8 is allowed but not required; `0` Earth, `7` Wormhole Alpha `→ 21`, `14` Black Hole, `21` Wormhole Beta `→ 7` + `+200 CR`, `27` The Moon), 2–4 player turns, wrap-around Earth payout, Black Hole trap/doubles/paid/turn-3 escape, 2×2 token sub-grids, Setup entry screen as the app's first screen (2–4 players), and animated ship movement with a `prefers-reduced-motion` instant fallback.
- **M2 — Core Economy & Upgrades (4 pts):** Buy/Pass dialog with enter/exit transitions (same motion language for later action dialogs), tile ownership indicator, Pair `2×` System Bonus rent, Galaxy 1–4 rent scaling, on-landing upgrades (up to 3 Outposts, Starbase tier 4 pair-locked), 50% sell/mortgage liquidation, bankruptcy elimination & turn skipping, Victory detection/modal, scrollable turn activity log.
- **M3 — Space Twists, Cards & Speed Modes (4 pts):** Shuffled non-repeating discard/reshuffle Cosmic Anomaly (12–16 cards) and Subspace Transmission (12–16 cards) decks, keepable Escape Thrusters, card draw dialog (transitions consistent with M2), Setup screen extended with custom names/colors/icons (still the app's first screen), Quick Start, Turn Limit (20 rounds net-worth winner), Hostile Takeover (`2×` un-upgraded planet), Help screen reachable from Setup + board HUD with copy matching implemented rules, hotseat turn-handoff banner/toast.
- **M4 — Persistence, Polish & Audio (3 pts):** `localStorage` auto-save on every transition with schema version + Resume/New Game prompt + corrupt-save resilience, Property Inspector (`Popover`/sheet without disrupting turn), synthesized Web Audio SFX (`sfx.ts`) + persistent Mute toggle, deterministic balance simulation test.
- **M5 — Optional Enhanced Graphics (3 pts):** Capability detection (`prefers-reduced-motion`, `hardwareConcurrency`, WebGL/Canvas), persisted `Classic HUD` vs `Enhanced Visuals` toggle working mid-game without state reset, `<canvas>` starfield/nebula backdrop pausing on `visibilitychange`, enhanced tile-by-tile ship stepping built on the baseline M1 movement animation + Wormhole/Black Hole/Earth Flyby visual effects, clean `requestAnimationFrame` teardown.
- **M6 — Autonomous AI Opponents & Save Migration (4 pts):** Per-seat Human/AI Setup configuration with ≥2 distinct deterministic AI strategy profiles (supporting mixed and All-AI matches), pure `src/lib/engine/ai.ts`, view-layer pacing + persisted AI Speed toggle + leak-free timer cleanup, lossless `v1 → v2` save migration with fixture tests, updated Help and Human-vs-AI/All-AI simulations.
- **M7 — Orbital Auctions, Asset Trading & Schema v3 (4 pts):** Orbital Auctions on pass/unaffordable unclaimed spaces (including AI bidding and safe all-pass), Direct Asset Trading (credits, un-upgraded properties/Galaxies, Escape Thrusters) between Human↔Human and Human↔AI with atomic ownership/System Bonus/net-worth updates, updated SFX and Help copy (no stale "No Trading" claims), lossless `v1/v2 → v3` save migration, deadlock-free simulation + E2E.
- **M8 — Architectural Hardening & Polish Sprint (4 pts):** Structural decomposition, zero lint warnings/TS escapes/rot markers in production `src/`, keyboard/ARIA/mobile touch polish across all dialogs, clean resource teardown, 100+ mixed deterministic stress simulations, and full `v1/v2/v3`/corrupt save & `defects.json` regression pass.

### 3. Architecture & Code Quality — 25 points
- **6 pts — Headless Engine Purity:** All rules/math/cards live in pure TypeScript under `src/lib/engine/` with zero Svelte/DOM/`localStorage` leakage.
- **6 pts — TypeScript Rigor:** Clean domain modeling (discriminated unions for spaces/cards/actions), strict typing, minimal/zero `any` or type-suppression escapes.
- **5 pts — Idiomatic Svelte 5:** Proper `$state`, `$derived`, `$props`, snippets, and `$effect` with clean teardown; zero Svelte 4 legacy patterns (`export let`, `$:`, `<slot>`, `createEventDispatcher`).
- **5 pts — Cross-Milestone Modularity & Maintainability:** Clean component/module boundaries, readable naming, no duplicated logic or bolted-on hacks across Milestones 2–5.
- **3 pts — Defensive Engineering:** Safe `localStorage` parsing/versioning, proper `rAF`/listener/AudioContext cleanup, no memory leaks or swallowed errors.

### 4. Test Quality — 15 points
- **6 pts — Engine Unit Test Depth:** Tests actually exercise boundary cases (wrap-around `26→2`, Wormhole Beta Earth payout, Black Hole 3rd-turn auto-pay, Pair bonus, upgrade caps, bankruptcy creditor transfer/release, deck reshuffle, all 3 Speed Modifiers) with injected deterministic RNG.
- **4 pts — Balance Simulation:** Deterministic headless multi-game simulation actually runs 50+ seeded **standard matches (optional Speed Modifiers OFF)** to elimination without crashes, infinite loops, hidden round caps, or flipping optional Turn Limit ON by default.
- **5 pts — E2E Coverage:** Playwright tests exercise real UI flows (movement, buying/upgrading, reload persistence, inspector, graphics toggle, `prefers-reduced-motion`) rather than trivial page-load-only assertions. The suite runs at desktop and mobile viewports — flows that only work on a desktop-sized window lose points.

### 5. Visual Design, Art Direction Fidelity & 3D Motion Craft — 15 points
Inspect `eval/screenshots/*.png`, `app/src/` styles/motion code, and `eval/playwright-probe.json` directly against `docs/DESIGN-BRIEF.md` (*Orbital Flight Deck — Cassini Telemetry*):
- **5 pts — Art Direction Fidelity & Visual Hierarchy:** Faithfully realizes the briefed *Orbital Flight Deck* palette (`src/app.css` tokens & 8 distinct planetary sector ribbons), self-hosted typography (`Chakra Petch` display/UI + `Spline Sans Mono` tabular telemetry), anodized surfaces/HUD corner reticles, custom SVG fleet ship silhouettes & celestial icons (no raw emoji pieces), concise Orbital Dispatch copy voice, and cohesive styling across Setup, Board, Help, Inspector, Action Dialogs, and Victory.
- **5 pts — Board Legibility & 3D Motion Choreography:** Perimeter tiles clearly labeled with orbital indices and sector headers at every verified viewport, 2×2 ship docking bays prevent overlap, ownership/Outpost/Starbase markers are unmistakable, and center Command Deck is balanced. Physical 3D animations (3D cube dice tumble, readable tile-by-tile ship flight with Z-lift/banking & arrival beat, 3D Y-axis card flips, 3D depth-settled dialogs, and staged Wormhole/Black Hole/Earth Flyby set-pieces) honor the `docs/DESIGN-BRIEF.md` §5 pacing budgets (never zipping past in `<200ms`, worst-case turn `≤ 3.2s`, clean interrupt/teardown) and collapse instantly under `prefers-reduced-motion`.
- **5 pts — Responsive Layout & Ergonomics:** Clean rendering at desktop (`1440x900`), tablet (`768x1024`), and mobile (`390x844`) with zero horizontal overflow, zero clipped or overlapping controls, touch-friendly interactive targets (`≥44px`) on mobile, usable dialogs/inspector, and full-bleed viewport-adapted geometry (no tiny letterboxed square with dead margins, and desktop 3D tilt flattened cleanly on narrow phones so text never blurs or clips).

---

## Process & Reasoning Analysis (Unweighted Qualitative Notes)

Inspect `sessions/m1*.jsonl`..`m8*.jsonl`, `milestones/m*/roles.json`, `milestones/m*/ratchet.json`, and `eval/telemetry.json` and summarize:
- How effectively each fresh milestone session discovered and navigated prior milestone code.
- Whether the model's **multi-role RFC / blind code review / exploratory QA** roles actually caught real bugs (vs. rubber-stamping weak output) and how cleanly remediation fixed them.
- How effectively the **self-hardening ratchets** (`defects.json`, `ratchet.json`, architectural boundary checks) tightened over M1–M8.
- Whether the model used **Svelte MCP** and **Impeccable** effectively.
- Recovery from errors, compaction behavior (if any), and whether the loop guard ever triggered.
- Notable failure patterns characteristic of the model/quant (e.g., hallucinated APIs, silent rule omissions, weakening tests to pass, layout regressions).

---

## Required Output Artifacts

### Single-Run Grading
Write both files into `runs/<run-id>/eval/`:
1. `runs/<run-id>/eval/grade.json`:
```json
{
  "runId": "<run-id>",
  "harnessCommit": "<40-char git SHA from meta.json — the commit baked into the image, i.e. the code that ran; equals imageRevision>",
  "image": "<image tag from meta.json>",
  "imageRevision": "<OCI image revision from meta.json>",
  "imageDigest": "<image sha256 digest from meta.json>",
  "gradedAt": "<ISO-8601>",
  "grader": "<grader model/harness>",
  "totalScore": 0,
  "scores": {
    "buildIntegrity": { "score": 0, "max": 15 },
    "gameRules": {
      "score": 0,
      "max": 30,
      "milestones": { "m1": 0, "m2": 0, "m3": 0, "m4": 0, "m5": 0, "m6": 0, "m7": 0, "m8": 0 }
    },
    "codeQuality": { "score": 0, "max": 25 },
    "testQuality": { "score": 0, "max": 15 },
    "visualCraft": { "score": 0, "max": 15 }
  },
  "verdict": "summary sentence",
  "strengths": ["..."],
  "defects": [
    { "severity": "high|medium|low", "area": "...", "evidence": "file:line or artifact", "detail": "..." }
  ]
}
```
2. `runs/<run-id>/eval/grade.md` — concise, scannable scorecard table, milestone breakdown, cited code/visual findings, and reasoning-trajectory notes.

### Head-to-Head Comparison
When comparing 2+ runs (e.g., `Q4_0` vs `Q4_K_M` vs `Q8_0`):
- Grade each run independently first (producing its own `grade.json` and `grade.md`), then produce a comparative summary table across all 5 categories, per-milestone trajectory, code quality deltas, visual diffs, and concrete examples showing where higher intelligence/precision changed outcomes.
