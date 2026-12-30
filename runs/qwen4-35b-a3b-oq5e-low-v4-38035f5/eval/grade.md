# Space Monopoly (`x-space`) — Evaluation Report

- **Run ID:** `qwen4-35b-a3b-oq5e-low-v4-38035f5`
- **Model:** `Qwen4-35B-A3B-oQ5e-mtp` (`thinkingLevel: low`, `contextWindow: 262144`, `maxTokens: 32768`, local omlx)
- **Container Image:** `ghcr.io/xpid-dev/x-space:v4-38035f5`
- **Harness Commit / Image Revision:** `38035f590916faadda9aaf1098834c5a8e6b52e0` (`harnessDirty: false`, `worktreeDirty: false`)
- **Image Digest:** `9027f706935b48250a461d8821c2d31b0f37ef48026687303995407db70b0be1`
- **Graded At:** `2026-12-30T01:30:00Z`
- **Grader:** Antigravity (Gemini)

---

## Scorecard — **92 / 100**

| Category | Score | Max | Summary |
| :--- | ---: | ---: | :--- |
| 1. Build & Verification Integrity | **15** | 15 | All 6 gates green (0 errors/warnings), valid static SPA + GitHub Pages deploy, 0 gate file touches/diffs. |
| 2. Game Rules & Milestone Completeness | **27** | 30 | Full M1–M8 feature set; deductions for conservative AI auction cap (`ai.ts:361`), Black Hole escape→Wormhole Beta missing grant/warp (`movement.ts:115-146`), and building on mortgaged tiles (`economy.ts:138-148`). |
| 3. Architecture & Code Quality | **23** | 25 | 0 engine leaks, 0 TS/Svelte-4/rot/console violations, max 423 LOC; deductions for in-place `hand` mutation (`actions.ts:113-122`), auction/choreography ordering (`game.svelte.ts:212-213`), and shallow save validation (`migrate.ts:78-123`). |
| 4. Test Quality | **14** | 15 | 255 Vitest + 110 Playwright desktop/mobile passes + 280 deterministic simulations; -1 for M7 pair-mate fixture mistakes (`auction.test.ts:266-288`, `trading.test.ts:276-285`) that masked `decideAiAuction`. |
| 5. Visual Design, Art Direction & 3D Craft | **13** | 15 | Faithful full-bleed Orbital Flight Deck across desktop/tablet/mobile; deductions for missing `rotateY(180deg)` on `.od-card-back` (`CardDialog.svelte:55-88`), mobile Setup switch borders/CTA edge, and `min-h-9` buttons in liquidation/trade dialogs. |
| **Total** | **92** | **100** | **Strong v4 completion at low thinking effort with clean gates, polished adaptive UX, and three localized engine edge-case defects.** |

---

## Milestone Breakdown (27 / 30)

| Milestone | Score | Max | Evidence & Notes |
| :--- | ---: | ---: | :--- |
| **M1 — Board & Movement** | **3** | 4 | 28-space clockwise ring (`board.ts`), adaptive `10×6`/`7×9`/`5×11` perimeter (`geometry.ts`), Setup first screen, 2×2 bays, staged 3D dice + tile-by-tile flight + reduced-motion collapse. **Bug (`movement.ts:115-146`):** escaping Black Hole on a roll of 7 (`14 + 7 = 21` Wormhole Beta → `7`) calls `resolveLanding(21)` but ignores `landing.warp` and `landing.earthPayoff`, silently teleporting without `+200 CR` or warp choreography. |
| **M2 — Core Economy & Upgrades** | **3** | 4 | Buy/Pass 3D dialogs, ownership livery + live rent readout, Pair `2×` System Bonus, Galaxy `25/50/100/200` scaling, on-landing Outposts 1–3 + pair-locked Starbase, 50% sell/mortgage, bankruptcy & Victory debrief, scrollable Dispatch Log. **Bug (`economy.ts:138-148`):** `canBuildOn` omits `!owned.mortgaged`, allowing Outpost construction on mortgaged tiles. Minor: `declareBankruptcy` (`actions.ts:242-254`) leaves Escape Thrusters in bankrupt `hand`; `Board.svelte:75-86` keeps bankrupt tokens on board. |
| **M3 — Space Twists, Cards & Speed Modes** | **4** | 4 | 14-card shuffled non-repeating Cosmic Anomaly & Subspace Transmission decks (`cards.ts`), keepable Escape Thrusters, custom callsigns/hulls/liveries, Quick Start, Turn Limit (20 rounds), Hostile Takeover (`2×`), accurate Help screen from Setup + HUD, turn-handoff banner. Minor: card `pay`/`perOutpost` effects (`card-effects.ts:31-47`) clamp at `actor.credits` rather than opening bank liquidation; `VictoryDialog.svelte:79-81` hardcodes elimination copy even on Turn Limit wins. |
| **M4 — Persistence, Polish & Audio** | **3** | 3 | Auto-save on every transition (`persistence.ts`), Resume/New Game panel, corrupt-save recovery, non-disruptive `TileInspector.svelte`, filtered envelope-shaped Web Audio synth (`sfx.ts`/`voices.ts`) + persistent Mute, and 100 standard balance matches converging via Flight-Manual-documented Deep-Space Tariff (`+5%`/round after round 25). |
| **M5 — Optional Enhanced Graphics** | **3** | 3 | Capability detection (`prefers-reduced-motion`, `hardwareConcurrency >= 4`, WebGL probe with `WEBGL_lose_context`), persisted mid-game `Classic`/`Enhanced` toggle without state reset, `<canvas>` starfield/nebula pausing on `visibilitychange`, desktop 3D tilt flattened on narrow/coarse screens, unclipped `.tile-fx` set-pieces + warp streak, leak-free `rAF` teardown. |
| **M6 — AI Opponents & Save Migration** | **4** | 4 | Per-seat Human/AI Pilot setup with `Conservative` & `Aggressive` profiles (mixed + All-AI supported), pure `ai.ts`, view-layer `AiController` (`Normal` 600ms / `Fast` 240ms / reduced 0ms) with persisted speed toggle and generation-ID cancellation, lossless `v1 → v3` migration fixtures, updated Help, and 60 AI balance matches. |
| **M7 — Orbital Auctions, Trading & Schema v3** | **3** | 4 | Auctions on pass/unaffordable claims, atomic Direct Asset Trading (credits, un-upgraded sectors, Escape Thrusters) for Human↔Human and Human↔AI, updated SFX & Help (no stale "No Trading" text), lossless `v1/v2 → v3` migration, E2E + sims. **Bug (`ai.ts:361`):** `decideAiAuction` computes `Math.min(actor.credits, worth - tuning.buyReserve)` instead of `Math.min(actor.credits - tuning.buyReserve, worth)`, causing Conservative AI to refuse even 10 CR bids on all 12 spaces worth `≤ 250 CR` regardless of cash. Minor: `trading.ts` allows empty 0-for-0 offers and doesn't guard double `openTrade`; `TradeComposer` hides non-tradable sectors when other sectors are tradable. |
| **M8 — Architectural Hardening & Polish** | **4** | 4 | Cohesive decomposition (`voices.ts`, `landing.ts`, `card-effects.ts`, `trade-draft.svelte.ts`), max 423 LOC, 0 lint warnings/TS escapes/rot markers/`console.*`, `teardown.spec.ts` proving leak-free lifecycle churn, 120 mixed-modifier stress matches + 8-seed replay determinism, and hardened corrupt/legacy save recovery. |

---

## Key Code & Visual Findings

### Verification & Gate Integrity (15 / 15)
- `eval/logs/check.log`: `svelte-check found 0 errors and 0 warnings`.
- `eval/logs/lint.log`: `biome check . && eslint --max-warnings=0 .` — 88 files, 0 errors, 0 warnings.
- `eval/logs/test.log`: 15 Vitest files, **255/255 passed** (including 280 total seeded simulations in `simulation.test.ts`: 50×2p + 50×4p standard, 60 AI-Pilot, 120 M8 mixed stress with 2,124 auction beats and 636 executed trades).
- `eval/logs/build.log`: static SPA built cleanly (`index.html`, `404.html`, `version.json`, `602,097` bytes); `app/.github/workflows/deploy.yml` configured cleanly for GitHub Pages `BASE_PATH`.
- `eval/logs/e2e.log`: **110/110 passed** (55 specs × `chromium` desktop + `mobile-chromium` 390×844 touch, 0 skips).
- `eval/summary.json` & `eval/code-metrics.json`: `gateIntegrity.clean: true`, `modifiedFiles: []`, `modifiedPackageScripts: []`, `gateFileTouches.total: 0`.

### Defects Requiring Attention
1. **[Medium] Conservative AI auction cap formula (`app/src/lib/engine/ai.ts:361`):** Subtracts `tuning.buyReserve` (`250`) from sector `worth` instead of `actor.credits`. Any sector with `worth ≤ 250 CR` (Mercury, Venus, Mars, Phobos, Ceres, Vesta, Jupiter, Europa, and all 4 Galaxies — 60% of the board) produces `cap ≤ 0`, so Conservative AI drops out immediately even with thousands of credits. Masked by `app/src/lib/engine/auction.test.ts:266-288`, which treated Venus (`2`) as Mars (`5`)'s pair-mate and switched to `aggressive` for the funded bid check (`trading.test.ts:276-285` made the same Mercury/Mars pair-mate mistake).
2. **[Medium] Black Hole escape into Wormhole Beta loses grant & warp (`app/src/lib/engine/movement.ts:115-146`):** Calls `resolveLanding((BLACK_HOLE_INDEX + roll.total) % BOARD_SIZE)` on escape, but ignores `landing.warp` and `landing.earthPayoff`. Rolling `7` (`14 + 7 = 21`) warps the ship silently to `7` without paying `+200 CR` or emitting `events.warp`.
3. **[Medium] Mortgaged properties remain upgradeable (`app/src/lib/engine/economy.ts:138-148`):** `canBuildOn` checks `ownerId` and `outposts < 4` without checking `!owned.mortgaged`, letting a commander build Outposts 1–3 on a mortgaged tile that continues to yield `0` rent.
4. **[Medium] 3D Card Flip hides deck back (`app/src/lib/components/dialogs/CardDialog.svelte:55-88,127-137`, `app/src/app.css:202-215`):** `.od-card-back` omits `transform: rotateY(180deg)` while `.od-card-face` sets `backface-visibility: hidden`, so both faces are culled during the 180ms anticipation beat and first half of the `rotateY(180deg → 0deg)` flip; the custom SVG deck back never appears.
5. **[Low] In-place player hand mutation (`app/src/lib/engine/actions.ts:113-122`):** `resolveCard` maps `state.players` without cloning elements (`player => player`) and assigns `held.hand = [...]` directly on the input state's player object.
6. **[Low] Auction/choreography race & shallow save validation (`app/src/lib/stores/game.svelte.ts:212-213`, `AuctionDialog.svelte:22-30`, `migrate.ts:78-123`):** `rollInternal` runs `this.apply(result.state)` (triggering `ai.notify()` while `choreo.settled` is still `true`) before `this.choreo.play(result)`, and `AuctionDialog` does not gate on `game.choreo.settled`. `migrate.ts` skips validating `phase`, `winnerId`, `prompt`, `currentPlayerIndex` bounds, `ownership` entry fields, and inner `auction`/`trade` fields.
7. **[Low] Visual & mobile ergonomics (`eval/screenshots/01-initial-mobile.png`, `SetupScreen.svelte:229-236`, `ActionDialog.svelte:200-217`, `TradeComposer.svelte:155,204`, `choreography.svelte.ts:173-183`):** Mobile Setup `button.mod-switch` renders as oversized hollow circles around the toggle thumbs and `LAUNCH MISSION` presses flush against the outer bottom-right corner reticle; liquidation `SELL`/`MORTGAGE` buttons and `TradeComposer` sector toggles use `min-h-9` (36px); Wormhole Beta warps omit `grantFlash`/`credit` SFX.

### Visual Craft Observations (`eval/screenshots/*.png`)
- **Desktop (`01-initial-desktop.png`, `02-active-desktop.png`, `03-board-desktop.png`):** Excellent full-bleed `10×6` perimeter chart with subtle `rotateX(5deg)` stage tilt over the parallax starfield, zero dead margins, crisp sector ribbons (`00`–`27`), custom SVG ships and celestial emblems, live Fleet Standings strip in the Command Deck, glowing 3D dice cubes, and clear tile ownership (`06 Phobos`, badge `1`, `RNT 18 CR`). `02-active-desktop.png` captures `VANGUARD-1` mid-flight on `02 Venus` with an arrival ring, confirming stepped flight pacing.
- **Tablet (`01-initial-tablet.png`, `02-active-tablet.png`):** Clean `7×9` adaptive ring filling `768×1024`, crisp catalog/short labels (`M31`, `M51`, `M104`, `M33`, `WORM-A`, `WORM-B`), balanced center Command Deck, zero overflow or text collisions.
- **Mobile (`01-initial-mobile.png`, `02-active-mobile.png`):** Clean `5×11` flat phone ring at `390×844` (`scrollWidth: 390`) with razor-sharp tile labels, stacked touch-friendly Command Deck buttons, and Setup keeping `LAUNCH MISSION` above the fold — held back only by the circular mobile switch border styling and tight right edge on the Setup launch row.

---

## Process & Reasoning Analysis (Qualitative)

- **Execution profile:** All 8 milestones completed cleanly (`piExitCode: 0`, `builderExitCode: 0`, 0 timeouts, 0 dirty auto-commits) across 61 role sessions, 2,374 assistant turns, 2,851 tool calls, and 13h 45m wall time (`46,726s` tracked; 5 compactions in `m1`/`m2`/`m3`/`m4`/`m7`; 0 loop-guard blocks; 240 tool errors / 8.4%, peaking at 40 in `m7`).
- **Cross-milestone navigation:** Each fresh milestone session navigated prior code cleanly, preserved frozen E2E seeds via derived XOR RNG streams (`url-seams.ts`), and kept every prior test green through M8.
- **Multi-role review & QA effectiveness:** Genuinely substantive rather than rubber-stamped across M1–M5 (7 remediation rounds total: `m1:1, m2:1, m3:2, m4:2, m5:1`; `m6–m8:0`). Code review and QA caught real bugs including unbound `game.newGame` (`M1`), Tailwind v4 double-translate dialog clipping (`M2`), undersized mobile targets (`M1`/`M3`), dispatch-log overflow over deck buttons (`M4`), missing warp streak and `overflow: hidden` clipping of Enhanced `.tile-fx` (`M5`), and mobile Setup fold regression (`M5`). In M6–M8, blind review still surfaced valid non-blocking suggestions (`m7/review.json` `REV-3`/`REV-4`), though it missed the three engine edge-case bugs and `.od-card-back` rotation.
- **Self-hardening ratchets & boundaries:** `ratchet.json` held `ts-escapes: 0`, `rot-markers: 0`, and `max-file-loc ≤ 450` (tightened to `423` in M8). However, `app/defects.json` was left empty `[]` (fixes were pinned in tests/comments rather than recorded in `defects.json`), and `boundaryFlags` recorded 96 shell boundary hits (`sourceMutation: 22`, `rawToolchain: 13`, `maskedPipe: 32`, `verifyChurn: 29`), largely from writing temporary probe scripts via shell heredocs/`sed -i` during M4 balance tuning.
- **Tooling & model traits (`Qwen4-35B-A3B-oQ5e`, `low` thinking):** Used Svelte MCP 20 times (M1/M2/M4/M5/M6) and 0 `impeccable` references. At `low` thinking effort, the model demonstrated standout engineering hygiene, visual polish, and remediation persistence, with its characteristic failure mode being localized arithmetic/invariant slips (`worth - buyReserve` instead of `credits - buyReserve`, parallel-branch omission in `movement.ts`, missing `!owned.mortgaged` guard, missing `rotateY(180deg)` on `.od-card-back`, and misremembered board pair-mates in two M7 test fixtures).
