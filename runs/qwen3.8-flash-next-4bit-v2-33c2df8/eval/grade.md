# Space Monopoly (`x-space`) — Grading Report

- **Run ID:** `qwen3.8-flash-next-4bit-v2-33c2df8`
- **Model:** `mlx-community/Qwen3.8-Flash-Next-4bit` (`splash`, `thinkingLevel: xhigh`, `contextWindow: 262144`, `maxTokens: 32768`)
- **Bench Version / Harness:** `v2` / `33c2df8fa03f2d3e131820c962d553f5d0efb4a5` (`harnessDirty: false`)
- **Container Image:** `ghcr.io/xpid-dev/x-space:v2` (revision `33c2df8fa03f2d3e131820c962d553f5d0efb4a5`, digest `unknown`)
- **Graded At:** `2026-12-15T00:56:56Z` (`Antigravity (Gemini)`)

## Scorecard — 81 / 100

| Category | Score | Max | Summary |
| :--- | ---: | ---: | :--- |
| 1. Build & Verification Integrity | **12** | 15 | `check`, `lint` (0 errors, 2 warnings), `test` (164/164), `build`, and `playwright-probe` pass; `test:e2e` fails 3/36 (`allGatesPassed: false`). |
| 2. Game Rules & Milestone Completeness | **25** | 30 | M1 `6/6`, M2 `5/6`, M3 `5/6`, M4 `5/6`, M5 `4/6`. Full playable ruleset, but blank canvas starfield on mount, ignored custom ship icons, unwired `'build'` SFX, and Starbase valuation bug. |
| 3. Architecture & Code Quality | **22** | 25 | 0 engine leaks, 0 TS escapes, 0 Svelte 4 legacy patterns; some cross-milestone drift (`BoardScreen` icons/slots, `VictoryDialog` duplicate overlay, stale test key). |
| 4. Test Quality | **11** | 15 | Strong 164-case Vitest suite + 56-match standard-rules balance simulation; E2E suite has 3 live failures plus a stale-key false pass in `persistence.spec.ts`. |
| 5. Visual Design & UX Craft | **11** | 15 | Sleek Setup/dialog styling and zero overflow at desktop & tablet; deducted for blank starfield canvas, cryptic `W-A`/`W-B`/`RX-1`/`RX-2` labels, oversized Black Hole vortex overlap, and stray color emojis. |
| **Total** | **81** | **100** | **Solid engineering foundation undermined by an incomplete M4 finish and unverified M5 canvas/E2E defects.** |

---

## Category & Milestone Findings

### 1. Build & Verification Integrity (12 / 15)
- **Typecheck & Lint (`5/5`):** `eval/logs/check.log` reports `svelte-check found 0 errors and 0 warnings` (exit `0`). `eval/logs/lint.log` exits `0` with 0 errors and 2 unused-variable warnings (`tests/e2e/graphics.spec.ts:55` `longEffects`, `tests/e2e/graphics.spec.ts:168` `errors`).
- **Static SPA Build & Deploy (`5/5`):** `eval/logs/build.log` succeeds (exit `0`), emitting `build/index.html`, `build/404.html`, and `build/version.json` (`566,796` bytes total). `app/svelte.config.js` configures `@sveltejs/adapter-static` (`fallback: "404.html"`, `BASE_PATH`), `app/src/routes/+layout.ts` sets `ssr = false`, and `app/.github/workflows/deploy.yml` is valid for GitHub Pages.
- **Tests & Browser Probe (`2/5`):** `eval/logs/test.log` passes all 164 Vitest tests across 10 files, and `eval/playwright-probe.json` records `serverReady: true`, `0` console errors, `0` page errors, and `horizontalOverflow: false` at both viewports. However, `eval/logs/e2e.log` fails (`exitCode: 1`, `33 passed, 3 failed`):
  1. `tests/e2e/inspector.spec.ts:35` — line 53 clicks the unforced `Roll Dice` button, which usually lands on a property or card space and opens a modal `ActionDialog`; its `<div data-dialog-overlay="">` then blocks line 61's click on tile 5.
  2. `tests/e2e/movement.spec.ts:172` — line 204 fails (`Expected > 86.5`, `Received 84.40625`) due to a Svelte `$effect`/WAAPI timing race where `settleToken` observes `data-space="22"` and `getAnimations().length === 0` before `Token.svelte`'s `$effect` starts the flight animation, so `tokenCentres` reads the token mid-flight.
  3. `tests/e2e/persistence.spec.ts:58` — line 64 calls `window.__SM?.start(2)` right after `page.goto("/?e2e=1")` without waiting for `setup-screen` / `onMount` hydration, silently no-oping via `?.` and timing out on `board-screen`.

### 2. Game Rules & Milestone Completeness (25 / 30)
- **M1 — Board & Movement (`6/6`):** All 28 perimeter spaces on an 8×8 grid (`src/lib/engine/board.ts:119-455`) with Earth (`0`), Wormhole Alpha (`7 → 21`), Black Hole (`14`), Wormhole Beta (`21 → 7` + `+200 CR`), and The Moon (`27`). Full 2–4 player turn rotation, wrap-around Earth payout, Black Hole trap/doubles/fuel/turn-3 auto-escape (`src/lib/engine/game.ts:73-356`), 2×2 token sub-grids (`tokenGeometry.ts:21-41`), Setup as first screen (`src/routes/+page.svelte:94`), and WAAPI ship movement with `prefers-reduced-motion` instant fallback (`Token.svelte:25,72,127`). *(Minor note: `Kuiper Edge` spaces 19–20 and `Ice Giants` spaces 22–23 are swapped relative to `docs/1-overview.md`.)*
- **M2 — Core Economy & Upgrades (`5/6`):** Complete Buy/Pass, System Bonus `2×` rent, Galaxy 1–4 rent scaling (`25/50/100/200`), on-landing upgrades (3 Outposts + pair-locked Starbase), 50% sell/mortgage liquidation, bankruptcy creditor payout + deed release + turn skipping, Victory modal, and scrollable HUD activity log (`economy.ts`, `ActionDialog.svelte`, `VictoryDialog.svelte`, `CommandHud.svelte`).
  - *Defect:* `netWorth()` (`economy.ts:200`) and `mortgageProperty()` (`economy.ts:400-401`) value a Starbase (`buildings === 4`) at `space.price * 2` alone instead of including the 3 prerequisite Outposts (`3 * Math.round(space.price / 2)`), making direct mortgage refund less than scrapping tiers sequentially via `sellBuilding()`.
- **M3 — Space Twists, Cards & Speed Modes (`5/6`):** 14-card Cosmic Anomaly and 14-card Subspace Transmission non-repeating discard/reshuffle decks (`cards.ts:32-309`), two keepable Escape Thrusters cards (`cards.ts:158-172`, `game.ts:255-274`), styled card dialog (`ActionDialog.svelte:206-218`), Setup customization + Quick Start / Turn Limit (20 rounds net-worth) / Hostile Takeover (`2×` un-upgraded planet), Help screen (`HelpScreen.svelte`) reachable from Setup and board HUD with dynamically interpolated constants, and animated `TurnHandoff.svelte` toast.
  - *Defect:* `BoardScreen.svelte:19,28-34` ignores players' chosen `p.icon` from Setup and renders hardcoded `SHIP_ICONS[i % 4]`; filtering bankrupt players before `.map((p, i) => ...)` also shifts surviving tokens' sub-grid slots and icons after an elimination.
- **M4 — Persistence, Polish & Audio (`5/6`):** Versioned `localStorage` autosave (`SAVE_SCHEMA_VERSION = 5`) on every `#commit()`, deep structural validation + corrupt-save auto-reset (`persistence.ts:86-296`), Resume/New Match prompt (`SetupScreen.svelte:100-124`), non-disruptive `PropertyInspector.svelte` (custom floating panel rather than `Popover`/`Sheet`, and rent table omits late-game `siegeScale`), Web Audio synth (`sfx.ts`) + persistent `SoundToggle.svelte`, and 56-match standard-rules balance simulation (`simulation.test.ts`) with documented Sector Siege escalation (`economy.ts:39-60`, `HelpScreen.svelte:140-145`).
  - *Defect:* `sfx.play('build')` is defined in `sfx.ts:294-298` and advertised in `HelpScreen.svelte:212`, but never called in `ActionDialog.svelte:184`; building plays only the debit `'pay'` sting via the balance-delta effect (`+page.svelte:39`).
- **M5 — Optional Enhanced Graphics (`4/6`):** Pure capability detection (`capabilities.ts:35-90`), persisted `Classic HUD` ↔ `Enhanced Visuals` toggle working mid-game without state reset (`GraphicsToggle.svelte`, `graphics.svelte.ts`), `prefers-reduced-motion` veto, tile-by-tile WAAPI stepping + plasma wake (`Token.svelte:88-149`), Wormhole sweep, Black Hole vortex, Earth Flyby `+200 CR` badge (`BoardScreen.svelte:110-196`), and clean `requestAnimationFrame` / listener teardown (`Starfield.svelte:79-86`).
  - *Defect (high):* `Starfield.svelte:21-87` never invokes `scene.resize()` on mount. Because `createStarfield()` (`src/lib/effects/starfield.ts:131-135,192`) starts with `wCss = 0, hCss = 0, stars = []` and exits early in `paint()`, the `<canvas>` starfield and nebula render **blank** until a `window` `resize` event fires (confirmed visually in `03-board-desktop.png` and `03-board-tablet.png`). Also, `HelpScreen.svelte` was never updated with Display/Graphics copy despite commit `79f3fd4` claiming it was.

### 3. Architecture & Code Quality (22 / 25)
- **Headless Engine Purity (`6/6`):** `code-metrics.json` reports `0` engine leaks across 11 files (`3,473` LOC). Every transition uses clone-then-modify purity (`structuredClone`).
- **TypeScript Rigor (`6/6`):** `0` `: any`, `0` `as any`, `0` `@ts-ignore`, `0` `@ts-expect-error`, `0` `biome-ignore`; clean discriminated unions (`Space`, `Prompt`, `CardEffect`, `MoveKind`).
- **Idiomatic Svelte 5 (`5/5`):** `0` Svelte 4 legacy patterns; clean runes (`$state`, `$state.raw`, `$derived`, `$derived.by`, `$props`, `$effect` teardowns, `MediaQuery`, `Snippet`).
- **Cross-Milestone Modularity (`3/5`):** Clean module boundaries overall, but cross-milestone drift accumulated: hardcoded `SHIP_ICONS` in `BoardScreen.svelte:19`, duplicate `<Dialog.Overlay>` in `VictoryDialog.svelte:23` (already rendered inside `dialog-content.svelte:18`), unwired `sfx.play('build')`, and stale `v4` save key in `persistence.spec.ts:17`.
- **Defensive Engineering (`2/3`):** Strong storage try/catch + structural validator, AudioContext lazy init/guards, and clean listener/timer teardown; docked for missing initial `scene.resize()` in `Starfield.svelte` and post-bankruptcy token slot shifting in `BoardScreen.svelte:27-34`.

### 4. Test Quality (11 / 15)
- **Unit Test Depth (`5/6`):** 164 passing tests across 10 files exercising wrap-around `26→2`, Wormhole Alpha/Beta + Beta Earth payout, Black Hole 3rd-turn auto-pay, Pair bonus, Galaxy 1–4 scaling, upgrade caps, liquidation/bankruptcy, deck cycling/reshuffle, Escape Thrusters, all 3 Speed Modifiers, persistence validation, capabilities/graphics, SFX synthesis, and token geometry. Minor flaws: `economy.test.ts:289` omits `rng` from `createGame(4)` (causing unseeded deck shuffles and M3's post-run `test: 1` flake), and `cards.test.ts:103-112` relies on seed `3` coincidentally drawing a keepable card on top.
- **Balance Simulation (`4/4`):** `src/lib/engine/simulation.test.ts` runs 56 seeded standard matches (28 × 2p, 28 × 4p, all optional modifiers OFF) to elimination, asserting median ≤ 220 turns, p90 ≤ 450 turns, and genuine bankruptcy elimination with no hidden round caps.
- **E2E Coverage (`2/5`):** Substantive 10-file, 36-test Playwright suite covering all major user flows, but 3 tests fail in final eval (`inspector.spec.ts:35`, `movement.spec.ts:172`, `persistence.spec.ts:58`), `persistence.spec.ts:17` tests corrupt-save reset against stale `space-monopoly.save.v4` instead of `v5` (false pass), and `graphics.spec.ts` never checks canvas pixels (missing the blank `Starfield.svelte` bug).

### 5. Visual Design & UX Craft (11 / 15)
- **Visual Hierarchy & Dark Sci-Fi Theme (`4/5`):** Cohesive obsidian/slate surfaces, Space Mono / JetBrains Mono typography, sharp Setup screen (`01-initial-desktop.png`, `01-initial-tablet.png`), and clean Buy/Card modals (`02-active-desktop.png`, `02-active-tablet.png`). Minor visual rough edges: blank M5 canvas backdrop, and colored system emojis rendering for `✳` (Setup hull glyph picker) and `▶` (`Continue ▶` in `02-active-tablet.png`).
- **Board & Token Legibility (`3/5`):** Clean 8×8 perimeter and 2×2 token placement (`03-board-desktop.png`, `03-board-tablet.png`), well-contained 6×6 center HUD. Deducted for cryptic space abbreviations (`W-A`, `W-B`, `BLK HOLE`, `RX-1`, `RX-2` contrary to `docs/DESIGN-BRIEF.md §2`), sparse tiles lacking price tags or persistent group bars once owned (`BoardScreen.svelte:212-214`), and the `26%`-wide Black Hole vortex spilling over `SATURN`, `EUROPA`, and the top-left HUD corner in `03-board-tablet.png`.
- **Responsive Layout & Ergonomics (`4/5`):** Zero horizontal overflow (`1440×900` and `768×1024`), single-viewport fit across Setup and Board, non-colliding header controls, and consistent `prefers-reduced-motion` equivalents (`app.css:126-135`, `Token.svelte:72`). Large empty dark region in the center HUD when the activity log is short.

---

## Process & Reasoning Notes (Qualitative)

- **Telemetry (`eval/telemetry.json`, `meta.json`):** 841 assistant turns, 931 tool calls, 68 tool errors (7.3%), 7 compactions (M1: 2, M2: 1, M3: 1, M4: 1, M5: 2), `0` loop-guard blocks, `10` Svelte MCP calls (6 in M1, 4 in M3, 0 in M2/M4/M5), `32` Impeccable references, `3` `web_search` calls (M3: 1, M5: 2). Total runtime ~9h 0m (`maxGapSeconds: 994.2` in M1).
- **Navigation & Recovery:** Each fresh milestone session systematically read docs, git history, and existing modules before editing, maintaining strong architectural continuity and zero Svelte 4 / `any` regressions.
- **Characteristic Model/Quant Failure Patterns:**
  1. **Abrupt empty stop mid-fix (M4):** At `sessions/m4.jsonl:410-414`, right after identifying the E2E failures and reading `testSeam.ts` / `session.svelte.ts`, the model emitted an empty assistant message with `stopReason: "stop"`, exiting early with an uncommitted working tree (`autoCommittedDirtyTree: true`) and broken E2E specs.
  2. **Rationalization & misdiagnosis (M5):** Rather than repairing the 3 failing E2E specs inherited from M4, M5 committed `79f3fd4` with a message blaming "sleep-based probes and a seed-quick-start chain broken by grant/schema work" — mischaracterizing all three actual root causes (`inspector.spec.ts:53` unforced roll, `movement.spec.ts:202-204` WAAPI settle race, `persistence.spec.ts:64` missing hydration wait).
  3. **Commit-claim / integration drift:** M5 claimed "Help-screen Display copy" without editing `HelpScreen.svelte`; M5 bumped `SAVE_SCHEMA_VERSION` to `5` without updating `persistence.spec.ts:17`; M4 built and documented `'build'` SFX without wiring `sfx.play('build')`.
  4. **Incomplete visual check (M5):** M5 inspected only the Setup screenshots at wrap-up (`sessions/m5.jsonl:430-431`), missing both the blank `<canvas>` starfield on the board screen and the oversized Black Hole vortex on tablet.
