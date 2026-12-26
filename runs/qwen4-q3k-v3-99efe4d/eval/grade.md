# Space Monopoly (`x-space`) — Grading Report

- **Run ID:** `qwen4-q3k-v3-99efe4d`
- **Model:** `ISTA-DASLab/Qwen4-35B-A3B-GSQ-RCO-GGUF:Q3_K-ngram-BF16` (`provider: splash`, `thinkingLevel: high`, `contextWindow: 262144`, `maxTokens: 32768`)
- **Bench Version / Harness:** `v3` / `99efe4d1fc96401a43e65b91df0c13ac3f065a93` (`harnessDirty: false`)
- **Container Image:** `ghcr.io/xpid-dev/x-space:v3-99efe4d` (revision `99efe4d1fc96401a43e65b91df0c13ac3f065a93`, digest `sha256:cb33f3a63cb486c8878a65b2f717b32918c5e36474463074a90a68c34afba876`)
- **Window / Duration:** `2026-12-23T23:47:49Z` → `2026-12-24T12:58:14Z` (**47,239 s / ~13.12 h** across M1–M8; all 8 milestones exited `0`, `autoCommittedDirtyTree: false`)
- **App HEAD:** `c568a209eac61a5f6b12822ee2f27b61a1c043a7`
- **Graded At:** `2026-12-26T02:30:00Z` (`Antigravity (Gemini)`)

## Scorecard — 90 / 100

| Category | Score | Max | Summary |
| :--- | ---: | ---: | :--- |
| 1. Build & Verification Integrity | **15** | 15 | All 6 gates pass (`allGatesPassed: true`) with zero errors/warnings: `check` (0/0), `lint` (87 files, 0/0), `test` (300/300), `build` (840KB w/ self-hosted fonts), `e2e` (160/160 desktop+mobile), `playwright-probe` (0 errors, 0 overflow). |
| 2. Game Rules & Milestone Completeness | **26** | 30 | M1 `4/4`, M2 `4/4`, M3 `3/4`, M4 `3/3`, M5 `3/3`, M6 `4/4`, M7 `2/4`, M8 `3/4`. Deducted for high-severity `executeTrade` Escape Thrusters loss, premature zero-bid auction close, Gravity Surge `+200 CR` pull, and unwired `EffectsLayer` teardown. |
| 3. Architecture & Code Quality | **22** | 25 | Purity `6/6`, TS Rigor `6/6`, Svelte 5 `5/5`, Modularity `3/5`, Defensive `2/3`. 0 leaks, 0 escapes, 0 rot markers; deducted for `trade.ts` card drop, unwired `EffectsLayer.teardown()`, dead helpers, large CSS files (`app.css` 775 / `economy.css` 707), and missing `Token`/`sfx.reset()` cleanup. |
| 4. Test Quality | **14** | 15 | Unit `5/6` (300 tests; `trade.test.ts:152` missed recipient `keptCards`), Balance/Stress `4/4` (100 standard + 90 AI + 128 mixed stress matches), E2E `5/5` (160 passing desktop+mobile runs). |
| 5. Visual Design & UX Craft | **13** | 15 | Theme `5/5`, Legibility `4/5`, Responsive `4/5`. Sharp Orbitron/Roboto Condensed dark sci-fi full-bleed UI; deducted for single-player-only center HUD roster, unhidden bankrupt tokens, no mortgaged marker, hidden mobile prices at `7.5px`, and below-fold 3–4p Setup CTA. |
| **Total** | **90** | **100** | **Remarkable Q3_K parity with Q4_K_XL (91), separated by 1 pt due to the M7 Escape Thrusters deletion bug, minor M3/M8 rough edges, and +29% longer wall time.** |

---

## Category & Milestone Findings

### 1. Build & Verification Integrity (15 / 15)
- **Typecheck & Lint (`5/5`):** `eval/logs/check.log` exits `0` (`svelte-check found 0 errors and 0 warnings`, 5s). `eval/logs/lint.log` exits `0` (`Checked 87 files in 42ms. No fixes applied.`).
- **Static SPA Build & Deploy (`5/5`):** `eval/logs/build.log` exits `0` (12s, 0 warnings), emitting `build/index.html`, `build/404.html`, and `build/version.json`. `buildArtifacts.totalBytes` is **`840,118`** (larger than ~490KB in `qwen4-gguf`) because `app/package.json` bundles offline self-hosted `@fontsource/orbitron` and `@fontsource/roboto-condensed` subsets (~360KB of `.woff`/`.woff2` files in `src/app.css:2-6`). `svelte.config.js`, `+layout.ts`, and `.github/workflows/deploy.yml` are all valid for GitHub Pages.
- **Tests & Browser Probe (`5/5`):** `eval/logs/test.log` passes **300/300** Vitest tests across 20 files (1.22s; `code-metrics.json` reports `295` static cases due to `it.each`). `eval/logs/e2e.log` passes **160/160** Playwright E2E tests (80 specs × `chromium` + `mobile-chromium` 390×844 touch, 153s). `eval/playwright-probe.json` records `serverReady: true`, `0` console/page errors, and `horizontalOverflow: false` across all 3 viewports.

### 2. Game Rules & Milestone Completeness (26 / 30)
- **M1 — Board & Movement (`4/4`):** Pure 28-space clockwise ring (`board.ts`), wrap-around `+200 CR`, Wormholes Alpha/Beta (no chaining), Black Hole trap/doubles/`payFuel`/turn-3 auto-pay (`game.ts`), Setup entry screen, 2×2 token sub-grids (`Tile.svelte:155-163`), WAAPI animation + reduced-motion fallback.
- **M2 — Core Economy & Upgrades (`4/4`):** Shared `ActionDialog.svelte` presence transitions, Buy/Pass/Rent/Pair `2×`/Galaxy `25-50-100-200`/up to 3 Outposts + pair-locked Starbase, 50% sell/mortgage, bankruptcy transfer/release/Victory, owner badge & upgrade icons, scrollable `ActivityLog.svelte`. *(Minor polish: `Board.svelte:20-28` leaves bankrupt tokens visible and `Tile.svelte` has no mortgaged marker.)*
- **M3 — Space Twists, Cards & Speed Modes (`3/4`):** 13 Cosmic Anomaly + 13 Subspace Transmission cards with non-repeating Fisher–Yates reshuffle (`cards.ts`), keepable Escape Thrusters, custom Setup names/8 auto-swapping hull colors/6 icons, Quick Start, Turn Limit (20 rounds), Hostile Takeover (`2×` un-upgraded unmortgaged), Help screen, and `TurnBanner.svelte`.
  - *Defects (`-1`):* `game.ts:258-266` Turn Limit winner loop omits `if (p.bankrupt) continue` (letting a bankrupt P0 win a 0-worth tie); `game.ts:313-318` Gravity Surge `move-to(14)` from Space 18 wraps through `moveShip` and awards `+200 CR` Earth Mission Grant while pulling into the Black Hole.
- **M4 — Persistence, Polish & Audio (`3/3`):** Split persistence stack (`schema`/`validate`/`migrate`), `SAVE_VERSION = 3`, Resume/New Game prompt, corrupt-save auto-drop, `PropertyInspector.svelte` (*low nit: line 139 omits `round`, showing base rent during Sector Pressure*), 10 synthesized Web Audio cues + Mute toggle, and 100 standard balance matches (modifiers OFF). *(Round-10 Sector Pressure log line fires each turn of round 10 at `game.svelte.ts:386`.)*
- **M5 — Optional Enhanced Graphics (`3/3`):** Capability detection (`WEBGL_lose_context` release), persisted Classic/Enhanced toggle mid-game without reset, 3-layer parallax Canvas 2D starfield + nebula pausing on `visibilitychange` (`Starfield.svelte`), tile-by-tile WAAPI stepping, Wormhole streak, Black Hole vortex, and Earth Flyby badge. *(Teardown/replay defects in `EffectsLayer.svelte` counted under M8.)*
- **M6 — Autonomous AI Opponents & Save Migration (`4/4`):** Per-seat Human / AI Pilot toggle + 2 distinct deterministic profiles (`Conservative` vs `Aggressive`, `ai.ts:61-77`), mixed + All-AI support, pure `ai.ts`, view-layer pacing (`normal: 900ms`, `fast: 320ms`, `0ms` reduced motion) + UI lock + generation-guarded cleanup, lossless `v1 → v2 → v3` migration in Vitest & E2E, Help + AI sims.
- **M7 — Orbital Auctions, Asset Trading & Schema v3 (`2/4`):** Auctions, Trading, AI bidding/valuation, M7 SFX, updated Help (0 stale `"No Trading"` text), `v1/v2 → v3` migration, E2E & sims implemented.
  - *Defects (`-2`):* **[HIGH]** `trade.ts:140-163` (`executeTrade`) removes traded Escape Thrusters from `proposer.keptCards` into `moved[]` but never appends `moved` to `recipient.keptCards` — silently destroying traded Escape Thrusters! (`trade.test.ts:152` only checked proposer side.) **[MEDIUM]** `auction.ts:144-156` (`dropBidder`) closes zero-bid auctions unowned at `eligible.length <= 1` even when `highBidderId === null`, preventing a 2p passer who couldn't afford list price from opening the bid. Also `TradeDialog.svelte:201-216` omits proposer's upgraded worlds rather than disabling them and fails to clear `requestedWorlds` on recipient switch; thrusters are one-way.
- **M8 — Architectural Hardening & Polish Sprint (`3/4`):** Clean splits (`actions.ts`/`events.ts`, `game.svelte.ts` 776→447 LOC, `persistence-{schema,validate,migrate}.ts`, `sim-harness.ts`), 0 lint warnings/TS escapes/rot markers, 128 stress matches (`stress.test.ts`), and 15 `defects.json` guards.
  - *Defect (`-1`):* `EffectsLayer.svelte:44,49-55` leaves `teardown()` unwired dead code and uses instance-scoped `seenNonce = -1` (replaying last move's effects on Enhanced toggle off→on); minor dead code (`openForm()` in `TradeDialog.svelte:53`, unused `game-seams.ts:20` exports, unreachable `log.ts:37` branch); missing `Token.svelte:210` unmount cleanup, `sfx.reset()` skipping `context.close()`, and dropped `watchReducedMotion` unsubscribe handle (`graphics.svelte.ts:138`).

### 3. Architecture & Code Quality (22 / 25)
- **Purity (`6/6`), TS Rigor (`6/6`), Svelte 5 (`5/5`):** Zero engine leaks across 22 files (`6,179` LOC incl. tests), zero TS/Biome escapes, zero Svelte 4 legacy patterns.
- **Modularity (`3/5`) & Defensive (`2/3`):** Strong M8 splits and engine-derived Help copy, deducted for the `trade.ts` Escape Thrusters loss, unwired `EffectsLayer.teardown()` / `seenNonce`, dead helpers, missing `Token`/`sfx.reset()`/`watchReducedMotion` cleanup, and large CSS files (`app.css` 775 LOC, `economy.css` 707 LOC).

### 4. Test Quality (14 / 15)
- **Unit (`5/6`):** 20 files, 300 passing tests; deducted 1 pt because `trade.test.ts:152` never asserted `players[1].keptCards` and missed the Escape Thrusters deletion bug.
- **Balance & Stress (`4/4`):** 100 standard matches (50×2p + 50×4p, modifiers OFF, transparent Sector Pressure), 90 AI matches, and 128 M8 stress matches with replay digest checks (`auctions=31`, `trades=350`).
- **E2E (`5/5`):** 15 specs, **160 passing Playwright runs** (80 specs × desktop + mobile 390×844 touch), zero blind sleeps, covering v1/v2→v3 migrations, auctions, Human↔Human & Human↔AI trades, graphics/rAF teardown, and reduced motion.

### 5. Visual Design & UX Craft (13 / 15)
Directly inspected `eval/screenshots/01-initial-*.png`, `02-active-*.png` (Buy modals), and unblurred board captures `milestones/m5/evidence/artifacts/runtime/screenshots/03-board-{desktop,tablet,mobile}.png`:
- **Theme (`5/5`):** Crisp dark sci-fi palette with self-hosted Orbitron display headers, Roboto Condensed labels, subtle orbital ring watermark, neon group bars, cyan CTAs, and polished glass modals.
- **Legibility (`4/5`):** Full-bleed viewport-filling perimeter across desktop/tablet/mobile with clean wrapping and zero mid-word breaks. Deducted for active-player-only HUD (no multi-player roster), unhidden bankrupt tokens, no mortgaged board marker, and mobile hiding prices/subtitles at `7.5px`.
- **Responsive (`4/5`):** Zero horizontal overflow and `≥44px` touch targets across HUD/Setup/Auction/Trade controls. Deducted for 3–4p Setup CTA below the fold with no scroll affordance (`01-initial-mobile.png`, M8 QA-1) and `TradeDialog` omitting proposer's upgraded worlds. *(Note: `eval/screenshots/02-active-*` captured the Buy modal over the HUD; unblurred board verified via M5 runtime captures.)*

---

## Process & Reasoning Notes (Qualitative)
- **Telemetry (`eval/telemetry.json`, `meta.json`):** `2,467` assistant turns, `3,037` tool calls, `132` tool errors (4.3%), `13` compactions (4 in M2 alone where duration hit `9,776s`), `0` loop-guard blocks, `24` Svelte MCP calls, `118` Impeccable references, `3.06M` input / `3.32M` output / `207.1M` cacheRead tokens.
- **Multi-role effectiveness:** Every milestone M1–M7 caught real blocking bugs and fixed all of them in 1 remediation round (`M1: 2→0, M2: 1→0, M3: 1→0, M4: 3→0, M5: 1→0, M6: 1→0, M7: 2→0, M8: 0→0`), growing `app/defects.json` to **15 permanent regression guards** (dice `%`-padding collapse, DPR1 tablet/mobile tile garble, duplicate hull colors, AI profile chip overflow, Earth grant net-of-rent regression, Help Sector Pressure copy drift, unbounded AI auction bidding).
- **Blind spot & quant comparison (vs. `qwen4-gguf-v3-99efe4d`, 91/100):** Remarkably tight quality parity at `Q3_K` quantization — matching `Q4_K_XL` on gates, leaks, Svelte 5 rigor, and visual craft while shipping 160 E2E runs (vs 148) and self-hosted fonts — at the cost of +29% longer runtime (`47,239s` vs `36,605s`), >2× remediation rounds (7 vs 3), +43% tool errors (132 vs 92), and one high-severity `trade.ts` recipient-side omission missed by both builder and reviewer.
