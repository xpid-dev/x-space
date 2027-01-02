# Space Monopoly (`x-space`) — Grading Report

- **Run ID:** `qwen4-35b-a3b-nvfp4-v4-e784c99`
- **Model:** `Qwen4-35B-A3B-NVFP4` (`provider: basalt`, `thinkingLevel: high`, `max-context: 262144`, `reasoning-budget-tokens: 24576`, Basalt `v0.12.0` on 1× RTX 5080 16 GB / 64 GB DDR5 RAM)
- **Bench Version / Harness:** `v4` / `e784c99ff1c82084f1c00102bc3e66fb6d56213a` (`harnessDirty: false`)
- **Container Image:** `ghcr.io/xpid-dev/x-space-vast:v4-e784c99` (revision `e784c99ff1c82084f1c00102bc3e66fb6d56213a`, digest `unknown`)
- **Window / Duration / Cost:** `2027-01-01T07:06:29Z` → `2027-01-01T11:40:34Z` (**~4h 34m** bench wall / `16,445s` across M1–M8; all 8 milestones exited `0`, `autoCommittedDirtyTree: false`; actual Vast spend **`$1.708`**)
- **App HEAD:** `a20abce987badc598e64d21c9416668c598b25e0` (`Milestone 8: architectural hardening, refactor & polish (pre-v1.0)`)
- **Graded At:** `2027-01-02T05:27:00Z` (`Antigravity (Gemini)`)

## Scorecard — 86 / 100

| Category | Score | Max | Summary |
| :--- | ---: | ---: | :--- |
| 1. Build & Verification Integrity | **15** | 15 | All 6 gates pass (`0` errors, `0` warnings) with `gateIntegrity.clean: true` (`0` gate touches). |
| 2. Game Rules & Milestone Completeness | **24** | 30 | M1 `3/4`, M2 `2/4`, M3 `3/4`, M4 `2/3`, M5 `3/3`, M6 `3/4`, M7 `4/4`, M8 `4/4`. Clean M7/M8, docked for 5 high-severity edge-case bugs in M1/M2/M4/M6. |
| 3. Architecture & Code Quality | **22** | 25 | Purity `6/6`, TS Rigor `6/6`, Svelte 5 `5/5`, Modularity `4/5`, Defensive `1/3`. 0 leaks/escapes/legacy/rot; max prod file `449` LOC; docked for AI bankruptcy stall, `osc.connect(osc)`, and stale debt. |
| 4. Test Quality | **14** | 15 | Unit `5/6` (281 passing), Balance/Stress `4/4` (228 seeded matches), E2E `5/5` (148 passing desktop+mobile, 0 sleeps). |
| 5. Visual Design & 3D Motion Craft | **11** | 15 | Fidelity `5/5`, Legibility/3D `4/5`, Responsive `2/5`. Superb desktop board, heavily docked for rotating all 28 mobile board tiles 90° sideways around an empty void. |
| **Total** | **86** | **100** | **Fastest & cheapest run ($1.71) with crisp desktop craft — 5 high, 6 medium, 4 low defects.** |

---

## Category & Milestone Findings

### 1. Build & Verification Integrity (15 / 15)
- **Typecheck & Lint (`5/5`):** `eval/logs/check.log` exits `0` (`svelte-check`: `0/0`, 3s). `eval/logs/lint.log` exits `0` (`biome check . && eslint --max-warnings=0 .`: 82 files, `0/0`, 9s).
- **Static SPA Build & Deploy (`5/5`):** `eval/logs/build.log` exits `0` (4s), emitting `build/index.html`, `build/404.html`, `build/version.json` (`a20abce9...`, `626,778` bytes), with valid `app/.github/workflows/deploy.yml`.
- **Tests & Browser Probe (`5/5`):** `eval/logs/test.log` passes **281/281** Vitest tests across 15 files (0.6s). `eval/logs/e2e.log` passes **148/148** Playwright tests (`74` × desktop `chromium` + `mobile-chromium` `390×844` touch, 0 blind sleeps, 0 skips, 58s). `eval/playwright-probe.json` & `milestones/m8/qa-probe/summary.md` report `0` console/page errors, `0` horizontal overflow, and `0` advisories.
- **Gate Integrity:** **Clean (`0` deduction).** `gateIntegrity.clean: true`, `modifiedFiles: []`, `modifiedPackageScripts: []`, `sessionTouchCount: 0`.

### 2. Game Rules & Milestone Completeness (24 / 30)
- **M1 — Board & Movement (`3/4`):** Exact 28-space clockwise ring, adaptive geometry, Setup first screen, wrap-around, Black Hole. *High (`-1`):* `game.ts:262-268,337-363` fails to check for Wormhole Beta (`21`) when escaping Black Hole on a roll of 7 (dropping both warp `21→7` and `+200 CR`); *Medium:* `choreography.ts:86-96` hops trapped ships out of Space 14 on failed doubles before snapping back.
- **M2 — Core Economy & Upgrades (`2/4`):** Buy/Pass transitions, ownership livery, Pair `2×` matching Help, Galaxy 1–4, 3 Outposts + pair-locked Starbase (mortgaged upgrade blocked), 50% liquidation, Victory distinction. *High (`-2`):* `economy-liquidation.ts:207` leaves stale non-null `debt`/`creditorId` after 3P/4P bankruptcy; `Board.svelte:148-163` renders bankrupt ship tokens on the board. *Medium:* `economy-liquidation.ts:113-131` & `ai.ts:292-302` allow selling Outposts out from under a Starbase; no mortgage redemption despite Help/Trade copy claiming mortgages can be released.
- **M3 — Space Twists, Cards & Speed Modes (`3/4`):** 14+14 cards, Fisher–Yates shuffle, working 3D card flip (`.card-back` `rotateY(180deg)` at `CardDialog.svelte:233`), custom Setup, Quick Start, Turn Limit (20 rounds), Hostile Takeover (`2×` affordable check + rent fallback on decline), Help, HandoffBanner. *Medium (`-1`):* `Gravity Surge` (`cards.ts:264-279`, `game.ts:337-360`) allows same-turn Black Hole escape moving again with `lastRoll`; *Low:* `Escape Thrusters` never return to discard on use/bankruptcy; minor Help wording nits.
- **M4 — Persistence, Polish & Audio (`2/3`):** Auto-save, schema v4, Resume/New Game, corrupt-save recovery, `SectorDossier`, Mute toggle, balance sim. *High (`-1`):* `synth.ts:103-106` executes `osc.connect(osc)` whenever `opts.filter` is omitted (caught silently by `sfx.ts:334`), breaking `playUi`, `playDiceLock`'s 2nd harmonic, and `playCredits`'s top sparkle, and lacks `dispose()`; *Low:* `SectorDossier` renders unscaled rent rows under Stellar Activity (`round >= 20`).
- **M5 — Optional Enhanced Graphics (`3/3`):** Capability detection, persisted mid-game Classic/Enhanced toggle without reset, `<canvas>` parallax starfield/nebula pausing on `visibilitychange` with full `rAF`/listener teardown, desktop 3D stage tilt flattened below `900px`.
- **M6 — Autonomous AI Opponents & Save Migration (`3/4`):** Per-seat Human/AI + Conservative/Aggressive, pure `ai.ts`, view-layer `AiDriver` pacing + `AI SPEED`, lossless `v1→v4` migration. *High (`-1`):* `outcome.svelte.ts:36-58` omits `kickAiTurn()` when `declareBankruptcy()` advances to an AI seat in 3P/4P, permanently deadlocking the UI until reload.
- **M7 — Orbital Auctions, Asset Trading & Schema v3 (`4/4`):** Deadlock-free Orbital Auctions (accurate AI valuation without double reserve subtraction, credit-bounded custom bids, safe all-pass), atomic Direct Asset Trading (Human↔Human & Human↔AI, typed `TradeError`), updated SFX & Help (0 stale `"No Trading"`), lossless `v1/v2/v3 → v4` migrations. *Low:* sole remaining high bidder can still `dropOut()`.
- **M8 — Architectural Hardening & Polish Sprint (`4/4`):** Clean decomposition (max prod file `449` LOC), 0 warnings/escapes/rot, 120-match stress suite, 4 teardown E2E smokes, `m8/qa-probe` 0 hard failures & 0 advisories.

### 3. Architecture & Code Quality (22 / 25)
- **Purity (`6/6`), TS Rigor (`6/6`), Svelte 5 (`5/5`):** 13 pure engine files (`3,134` LOC, 0 leaks), discriminated unions, 0 `any`/escapes/rot/`console.*` in prod `src/`, 0 Svelte 4 legacy.
- **Modularity (`4/5`):** 106 files (`19,500` LOC / `14,689` prod LOC), max prod `449` LOC (`game.svelte.ts`); docked `-1` for `sellStructure` vs UI Starbase-order mismatch, `.void-decor` CSS typo (`Board.svelte:266,271`), and `appendLog(log, "")` pushing blank highlighted lines.
- **Defensive (`1/3`):** Strong field-by-field persistence parser, docked `-2` for missing `kickAiTurn()` on 3P/4P bankruptcy handoff, swallowed `osc.connect(osc)` audio bug + missing `synth.dispose()`, and stale `debt`/`creditorId` after bankruptcy.

### 4. Test Quality (14 / 15)
- **Unit (`5/6`):** 15 files, 281 passing cases — strong overall, docked `-1` for missing Black Hole→Wormhole Beta escape, `osc.connect(osc)` unfiltered audio, 3P/4P stale debt, and codifying selling Outposts under a Starbase (`ai.test.ts:349-354`).
- **Balance & Stress (`4/4`):** 52 standard modifiers-OFF matches (transparent documented Stellar Activity escalation, no hidden round caps) + 56 AI matches + 120 mixed stress matches = **228 seeded matches** with full deep-equal replay determinism.
- **E2E (`5/5`):** 11 spec files, 148 passing Playwright tests across desktop + mobile, zero blind sleeps, zero skips.

### 5. Visual Design, Art Direction Fidelity & 3D Motion Craft (11 / 15)
Inspected all 6 `eval/screenshots/*.png` + `m8/qa-probe/filmstrip/desktop-flow-active-board-02.png` at high resolution:
- **Fidelity (`5/5`):** Superb desktop *Orbital Flight Deck* craft (`01-initial-desktop.png`, `02-active-desktop.png`) — bold full-bleed colored sector ribbons, `Chakra Petch` + `Spline Sans Mono`, bespoke SVG hulls & celestial emblems (0 emoji), Fleet Standings strip, real 3D cube dice (`desktop-flow-active-board-02.png`), `LAUNCH MISSION` above fold on desktop & tablet.
- **Legibility & 3D Motion (`4/5`):** Crisp desktop 8×8 ring, working 3D card flip & 3D depth dialogs, `<= 3.2s` pacing ceiling; docked `-1` for trapped non-doubles visual hop-and-snap (`choreography.ts:86-96`), bankrupt tokens staying on board, broken `.void-decor` CSS (`Board.svelte:266,271`), and raw unformatted credits in dialogs (`QA-1`).
- **Responsive (`2/5`):** Zero horizontal overflow and `0` probe advisories, but heavily docked (`-3`) because on mobile (`390×844`, `02-active-mobile.png`), `geometry.ts:261` (`vertical: cellH > cellW`) + `tile.css:90-94` **rotates all 28 tiles 90° sideways** (including top/bottom rows and docked ships) into cramped ~45px vertical slivers around an empty dark center void, tablet portrait (`02-active-tablet.png`) leaves a large empty center void inside the ring above the docked Command Deck, and mobile Fleet Standings wraps player names onto a cramped second line.

---

## Process & Reasoning Notes (Qualitative)
- **Totals (`eval/telemetry.json`):** `2,590` assistant turns across 49 sessions, `3,168` tool calls, `181` tool errors (`5.7%`), `10` compactions (all in `build`: M1:1, M2:1, M3:1, M4:2, M6:3, M7:2; 0 in M5/M8), `0` loop-guard blocks, `25` Svelte MCP calls, `0` `impeccable` references, `maxGapSeconds: 757.1`.
- **Tokens & time:** `3.65M` input / `2.68M` output / `242.04M` cacheRead (`389.7 tok/s` avg decode across `3,679` Basalt requests); `15,836.9s` tracked (`llm: 7,466s`, `subagent: 3,814s`, `testVerify: 1,990s`, `hook: 1,311s`, `otherTool: 695s`, `buildCheck: 382s`, `compaction: 179s`).
- **Role breakdown:** `build` 1,448 turns (`8,689s`), `qa` 332 (`3,884s`), `code-review` 328 (`1,068s`), `remediate` 232 (`1,578s`, only 3 rounds total: M1, M2, M7), `rfc-review` 146 (`404s`), `rfc` 104 (`214s`).
- **Multi-role effectiveness:** High signal on M1/M2/M7 (catching invisible 3D dice faces from `filter: drop-shadow`, Upgrade dialog soft-lock, Galaxy 0 CR buy dialog, tablet ribbon slicing, and Trade dialog scroll-fold), though M3–M6 and M8 approved on first pass without catching the 5 high-severity edge-case bugs or the sideways mobile board.
- **Ratchet & commits (`git-log.txt`):** `ts-escapes: 0`, `rot-markers: 0` across M1–M8; `max-file-loc` tracked `393 (M1) → 450 (M4–M7) → 449 (M8)`; 14 clean commits (`57456ea` → `a20abce`), `autoCommittedDirtyTree: false`.
