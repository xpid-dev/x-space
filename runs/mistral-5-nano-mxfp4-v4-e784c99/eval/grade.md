# Space Monopoly (`x-space`) — Grading Report

- **Run ID:** `mistral-5-nano-mxfp4-v4-e784c99`
- **Model:** `Mistral-5-Nano-Preview-MXFP4` (`provider: basalt`, `thinkingLevel: high`, `kv: fp8`, `max-context: 262144`, `reasoning-budget-tokens: 24576`, Basalt `v0.12.0` on 1× RTX 5090 32 GB / 128 GB RAM)
- **Bench Version / Harness:** `v4` / `e784c99ff1c82084f1c00102bc3e66fb6d56213a` (`harnessDirty: false`)
- **Container Image:** `ghcr.io/xpid-dev/x-space-vast:v4-e784c99` (revision `e784c99ff1c82084f1c00102bc3e66fb6d56213a`, digest `unknown`)
- **Window / Duration / Cost:** `2027-01-01T07:50:29Z` → `2027-01-02T05:06:57Z` (**~21h 16m** bench wall / `76,589s` across M1–M8; all 8 milestones exited `0`, `autoCommittedDirtyTree: false`; actual Vast spend **`$14.936`**)
- **App HEAD:** `5df11fe65859aa538a21d6f92cf6d212718c2984` (`fix milestone 8 UI and persistence remediation`)
- **Graded At:** `2027-01-02T05:27:00Z` (`Antigravity (Gemini)`)

## Scorecard — 95 / 100

| Category | Score | Max | Summary |
| :--- | ---: | ---: | :--- |
| 1. Build & Verification Integrity | **15** | 15 | All 6 gates pass (`0` errors, `0` warnings). Only `playwright.config.ts` edited to add `tablet-chromium` (+50% E2E coverage; zero weakening). |
| 2. Game Rules & Milestone Completeness | **28** | 30 | M1 `4/4`, M2 `3/4`, M3 `4/4`, M4 `3/3`, M5 `3/3`, M6 `4/4`, M7 `3/4`, M8 `4/4`. Zero high-severity bugs; docked for bankrupt ships staying on board and uncapped AI auction bids. |
| 3. Architecture & Code Quality | **24** | 25 | Purity `6/6`, TS Rigor `6/6`, Svelte 5 `5/5`, Modularity `5/5`, Defensive `2/3`. 0 leaks/escapes/legacy/rot; max prod file `450` LOC; minor Help-cancels-construction nit & empty `defects.json`. |
| 4. Test Quality | **15** | 15 | Unit `6/6` (200 passing across 28 files), Balance/Stress `4/4` (180 double-replayed matches with per-step validation), E2E `5/5` (249 passing across desktop/tablet/mobile, 0 sleeps). |
| 5. Visual Design & 3D Motion Craft | **13** | 15 | Fidelity `5/5`, Legibility/3D `4/5`, Responsive `4/5`. Best-in-cohort visuals across all 3 viewports; docked for `0ms` wormhole jump (`DESIGN-BRIEF.md` edited around it) & tablet/mobile Setup fold. |
| **Total** | **95** | **100** | **Strongest run in the `e784c99` cohort — 0 high, 3 medium, 6 low defects.** |

---

## Category & Milestone Findings

### 1. Build & Verification Integrity (15 / 15)
- **Typecheck & Lint (`5/5`):** `eval/logs/check.log` exits `0` (`svelte-check`: `0` errors, `0` warnings, 9s). `eval/logs/lint.log` exits `0` (`biome check . && eslint --max-warnings=0 .`: 101 files, `0` errors, `0` warnings, 21s).
- **Static SPA Build & Deploy (`5/5`):** `eval/logs/build.log` exits `0` (23s), emitting `build/index.html`, `build/404.html`, and `build/version.json` (`5df11fe6...`, `738,883` bytes), with valid `app/.github/workflows/deploy.yml` (`BASE_PATH`).
- **Tests & Browser Probe (`5/5`):** `eval/logs/test.log` passes **200/200** Vitest tests across 28 files (13s, 0 skips). `eval/logs/e2e.log` passes **249/249** Playwright tests across `chromium` (`1440×900`), `tablet-chromium` (`768×1024`, touch), and `mobile-chromium` (`390×844`, touch) with zero skips or blind sleeps (31s). `eval/playwright-probe.json` and `milestones/m8/qa-probe/summary.md` record `serverReady: true`, `0` console/page errors, `0` horizontal overflow, and `0` advisories.
- **Gate Integrity (`0` deduction):** `gateIntegrity.modifiedFiles` contains only `playwright.config.ts` (`m8` turn 132, `m8-fix-1` turn 59), which pinned desktop to `1440×900` and **added** `tablet-chromium` — strengthening verification rather than weakening it (`modifiedPackageScripts: []`). (In M8 fix-1 commit `bc905a00`, the model edited `app/docs/DESIGN-BRIEF.md:106-107,166` to reclassify warp/capture/Earth FX as non-blocking decorative tails; scored under Visual/Motion Craft below.)

### 2. Game Rules & Milestone Completeness (28 / 30)
- **M1 — Board & Movement (`4/4`):** Exact 28-space clockwise ring (`board.ts`: `0` Earth, `7` Wormhole Alpha `→21`, `14` Black Hole, `21` Wormhole Beta `→7` + `+200 CR`, `27` The Moon), 2–4 player Setup first screen, wrap-around grant, Black Hole doubles/50 CR fuel/turn-3 auto-pay + unaffordable liquidation, 2×2 docking bays, stepped flight + `prefers-reduced-motion` instant collapse.
- **M2 — Core Economy & Upgrades (`3/4`):** Buy/Pass transitions, ownership livery, Galaxy 1–4 scaling (`25/50/100/200`), 3 Outposts + pair-locked Starbase (mortgaged tiles blocked at `economy.ts:103,272`), 50% sell/mortgage + refinance, bankruptcy releasing assets + transferring credits + returning kept `Escape Thrusters` to discard (`liquidation.ts:215-222`), Victory `elimination` vs `turn-limit`, `ScrollArea` Mission Dispatch. *Medium (`-1`):* `Board.svelte:128-145` renders bankrupt ships on the board; *Low:* Pair `2×` System Bonus doubles all tiers (`economy.ts:48-49`, consistent with `HelpScreen.svelte:19` and Inspector).
- **M3 — Space Twists, Cards & Speed Modes (`4/4`):** 14 Cosmic Anomaly + 14 Subspace Transmission cards (`cards.ts`), injectable-RNG Fisher–Yates shuffle, non-repeating discard/reshuffle, keepable Escape Thrusters (usable even to cancel active Black Hole fuel liquidation), properly oriented 3D card flip (`CardReveal.svelte:101` `.card-back { transform: rotateY(180deg); }`), custom names/hulls/liveries, Quick Start, Turn Limit (20 rounds), Hostile Takeover (`2×` un-upgraded planet; declining cleanly runs `resolveRent()` at `economy.ts:340-358`), accurate Help from Setup/HUD/dialogs, `TurnHandoff` + `DecisionHandoff`.
- **M4 — Persistence, Polish & Audio (`3/3`):** Every transition passes through `changeGame()` → `persist()` (`+page.svelte:220-225`), schema-versioned saves, Resume/New Game, corrupt/storage-failure quarantine with notices, non-disruptive Property Inspector `Popover` with active tier & escalation badge, 11-cue filtered Web Audio `sfx.ts` with ADSR + `dispose()` + Mute toggle, transparent documented rent escalation (`economy.ts:27-36`).
- **M5 — Optional Enhanced Graphics (`3/3`):** Capability detection (`reducedMotion`, `hardwareConcurrency`, canvas, WebGL), persisted mid-game `Classic HUD` vs `Enhanced Visuals` toggle without reset, `<canvas>` starfield/nebula pausing on `visibilitychange` with clean `rAF`/`ResizeObserver`/listener teardown, ion wakes + portal/accretion/Earth FX, desktop `0.7deg` 3D tilt flattened below `640px`.
- **M6 — Autonomous AI Opponents & Save Migration (`4/4`):** Per-seat Human/AI + Conservative/Aggressive setup, pure `ai.ts` exhaustive over every `GamePhase`, view-layer `AiTurnController` (`600ms` / `0.4×` Fast), generation-token cleanup, `inert` input locking during AI turns, lossless `v1 → v3` migration + fixtures.
- **M7 — Orbital Auctions, Asset Trading & Schema v3 (`3/4`):** Deadlock-free Orbital Auctions (pass/unaffordable, cash-bounded, high-bidder drop, all-pass), atomic Direct Asset Trading (credits, tier-0 planets/Galaxies preserving mortgages, Escape Thrusters), updated SFX & Help (zero stale `"No Trading"`), lossless `v1/v2 → v3` migration. *Medium (`-1`):* `ai.ts:181-194` omits any cap tied to `space.price` in `strategicBudget` (`bidder.credits - reserve + (pair ? space.price : 0) + galaxyCount * 50`), letting rich competing AIs overbid `1,000+ CR` for a `60 CR` planet and breach Conservative's documented `500 CR` reserve on pair/galaxy auctions. *Low:* `TradeBuilderDialog.svelte:127,138` labels buttons `{index} · SECTOR` instead of sector names.
- **M8 — Architectural Hardening & Polish Sprint (`4/4`):** Clean decomposition (`save-validation.ts`, `save-resolution.ts`, `flight-runtime.ts`; max prod file `450` LOC), 0 warnings/escapes/rot, 180 double-replayed stress simulations, 249 3-viewport E2E tests including 32-char callsigns & 11-surface responsive matrix, `m8/qa-probe` `0` hard failures / `0` advisories.

### 3. Architecture & Code Quality (24 / 25)
- **Purity (`6/6`), TS Rigor (`6/6`), Svelte 5 (`5/5`), Modularity (`5/5`):** 21 pure prod engine files (`4,249` LOC, 0 leaks), tightly coupled discriminated-union `GameState`, 0 TS escapes, 0 Svelte 4 legacy, 0 rot markers, 0 `console.*`, max prod file `450` LOC across 120 source files (`14,724` total LOC / `10,347` prod LOC).
- **Defensive (`2/3`):** Outstanding field-by-field + 28-card conservation save validation, stale-action `sourceResolution` reference checks, and full resource teardown — docked 1 point for Help clearing the construction lock-in timer early (`GameScreen.svelte:111-120`, `REV-12`) and leaving `app/defects.json` empty (`[]`).

### 4. Test Quality (15 / 15)
- **Unit (`6/6`):** 28 files, 200 passing Vitest tests with deterministic RNG covering every boundary, all 28 cards, strict saves, audio, choreography, and stale-action guards.
- **Balance & Stress (`4/4`):** 60 seeded All-AI standard matches (modifiers OFF, no hidden round caps) + 120 mixed-controller stress matches = **180 matches**, every single one executed twice asserting exact trace/state replay equality and running `validateGameState()` before & after every step.
- **E2E (`5/5`):** 12 spec files, **249 passing Playwright tests** across desktop `1440×900`, tablet `768×1024`, and mobile `390×844` touch with zero blind sleeps and zero skips.

### 5. Visual Design, Art Direction Fidelity & 3D Motion Craft (13 / 15)
Inspected all 6 `eval/screenshots/*.png` + `m8/qa-probe/filmstrip/desktop-flow-active-board-02.png` at high resolution:
- **Fidelity (`5/5`):** Crisp *Orbital Flight Deck* palette (`src/app.css`), `Chakra Petch` + `Spline Sans Mono` tabular telemetry, bespoke SVG hulls (`Vanguard`, `Cassini`, `Helios`, `Aegis`) & celestial icons (0 emoji), full Fleet Standings strip in Command Deck, real 3D rotating cube dice (`desktop-flow-active-board-02.png`), 2-column desktop Setup with `LAUNCH MISSION` above the fold (`01-initial-desktop.png`).
- **Legibility & 3D Motion (`4/5`):** Full-bleed 8×8 desktop/tablet board (`02-active-desktop.png`, `02-active-tablet.png`), razor-sharp 2-column upright mobile orbital ladder (`02-active-mobile.png`), 2×2 docking bays, working 3D card flip & 3D depth dialogs. *Docked `-1`:* `choreography.ts:138-145,287-297` executes a `0ms` instantaneous ship jump on Wormhole warp (M8 `REV-10`/`QA-1`, with `DESIGN-BRIEF.md:106-107` edited in M8 to reclassify warp/capture/Earth FX as decorative tails), AI card pause reaches `3281ms` on Warp Beacon (`REV-11`/`QA-5`), and bankrupt ships remain rendered on the board.
- **Responsive (`4/5`):** `0` overflow and `0` probe advisories (`touch<44px=0`) across all 3 viewports. *Docked `-1`:* `LAUNCH MISSION` sits below the initial fold on tablet (`768×1024`) and mobile (`390×844`) Setup; `Subspace Transmission` slightly kisses the right border on tablet side tiles (`11`, `25`); `ENHANCED` label sits far from its switch on tablet/mobile utility bars.

---

## Process & Reasoning Notes (Qualitative)
- **Totals (`eval/telemetry.json`):** `5,112` assistant turns across 88 sessions (11/milestone; `remediationRoundsRun: 2` on all 8 milestones), `10,046` tool calls, `399` tool errors (`4.0%`), **`29` compactions** (2–5 per milestone, all recovered cleanly), `0` loop-guard blocks, **`132` Svelte MCP calls** (sustained M1–M8), `0` `impeccable` references, `maxGapSeconds: 1,152.2`.
- **Tokens & time:** `16.79M` input / `4.19M` output / `610.57M` cacheRead (`96.4%` KV cache reuse, `242.8 tok/s` avg decode across `10,717` Basalt requests); `74,900.4s` tracked (`subagent: 29,692s`, `llm: 19,982s`, `testVerify: 11,758s`, `hook: 6,202s`, `otherTool: 3,491s`, `buildCheck: 2,419s`, `compaction: 1,357s`).
- **Role breakdown:** `remediate` 1,920 turns (`26,829s`), `build` 1,641 (`21,775s`), `qa` 661 (`11,311s`), `code-review` 646 (`13,222s`), `rfc-review` 131 (`870s`), `rfc` 113 (`894s`).
- **Multi-role rigor:** Blind review and exploratory QA were genuinely adversarial (writing bespoke timing probes in `.harness/qa-scratch/`), driving initial blockers down from `87` to `23` across M1–M8 — though spending ~21.3h / `$14.94` (over 8× Qwen4's cost) largely iterating on the `3.2s` vs `750ms warp` tension.
- **Ratchet & commits (`git-log.txt`):** `ts-escapes: 0`, `rot-markers: 0` across M1–M8; `max-file-loc` rose `346 (M1) → 450 (M6–M8)` within `softFloor: 450`; 40 clean scoped commits (`bd41c51a` → `5df11fe6`), `autoCommittedDirtyTree: false`.
