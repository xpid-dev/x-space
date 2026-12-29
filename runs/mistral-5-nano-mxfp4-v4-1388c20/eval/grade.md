# Space Monopoly (`x-space`) — Grading Report

- **Run ID:** `mistral-5-nano-mxfp4-v4-1388c20`
- **Model:** `Mistral-5-Nano-Preview-MXFP4` (`provider: basalt`, `thinkingLevel: high`, Basalt `main` `4e57c772e4` on RTX 5090)
- **Bench Version / Harness:** `v4` / `1388c2051b62f3d93ee1b5090867e8b409761825` (`harnessDirty: false`)
- **Container Image:** `ghcr.io/xpid-dev/x-space-vast:v4-basalt-main-1388c20` (revision `1388c2051b62f3d93ee1b5090867e8b409761825`, digest `unknown`)
- **Window / Status:** `2026-12-28T01:21:38.447513+00:00` → **`completedAt: null`** (hit 20h ceiling mid-M8 `build` at ~19h50m; M1–M7 exited `0` with `check=0`, `lint=0`, `test=0`, `build=0`, `probe=0`; `m8-rfc` and `m8-rfc-review` finished; `m8.jsonl` reached 414 lines / 127 assistant turns ending `2026-12-28T21:11:54.982Z`)
- **App HEAD:** `2d149c00c411377eab752efd919756cdd0c3fe6a` (`Fix Milestone 7 auction and save validation`) with uncommitted M8 edits (`versionJson.sha`: `2d149c00c411377eab752efd919756cdd0c3fe6a-dirty`)
- **Graded At:** `2026-12-29T00:06:00Z` (`Antigravity (Gemini)`)

## Scorecard — 84 / 100

| Category | Score | Max | Summary |
| :--- | ---: | ---: | :--- |
| 1. Build & Verification Integrity | **8** | 15 | `lint`, `test`, `build`, `playwright-probe` pass; `check` (2 TS errors) and `e2e` (5 failed / 33 passed before `maxFailures: 5`) fail due to mid-M8 cutoff. Gate integrity clean. |
| 2. Game Rules & Milestone Completeness | **27** | 30 | M1 `4/4`, M2 `4/4`, M3 `4/4`, M4 `3/3`, M5 `3/3`, M6 `4/4`, M7 `3/4`, M8 `2/4`. M7 `QA-1` unresolved; M8 cut off mid-build. |
| 3. Architecture & Code Quality | **23** | 25 | Purity `6/6`, TS Rigor `5/6`, Svelte 5 `5/5`, Modularity `4/5`, Defensive `3/3`. 0 escapes/leaks/legacy/rot across all `src/`. |
| 4. Test Quality | **13** | 15 | Unit `6/6` (249 passing), Balance `4/4` (120 standard + 20 Fast-Pace + 4 trade/auction), E2E `3/5` (exits 1 at 33/182). |
| 5. Visual Design & UX Craft | **13** | 15 | Theme `5/5`, Legibility `4/5`, Responsive `4/5`. Strong dark sci-fi palette & 0 overflow; Setup CTA below fold & dialog top utility strip clutter. |
| **Total** | **84** | **100** | **Solid M1–M7 implementation docked by mid-M8 cutoff red gates + M7 reduced-motion Escape auction deadlock.** |

---

## Category & Milestone Findings

### 1. Build & Verification Integrity (8 / 15)
- **Typecheck & Lint (`2/5`):** `eval/logs/lint.log` exits `0` (`biome check . && eslint --max-warnings=0 .`, 103 files, 0 warnings, 34s). `eval/logs/check.log` exits `1` (25s) with 2 TS errors at `src/lib/components/ui/dialog/dialog-content.svelte:19:25` (`tabindex="0"` string literal instead of `tabindex={0}`).
- **Static SPA Build & Deploy (`5/5`):** `eval/logs/build.log` exits `0` (36s), emitting `build/index.html`, `build/404.html`, and `build/version.json` (`501,799` bytes). Valid `adapter-static` and `app/.github/workflows/deploy.yml`.
- **Tests & Browser Probe (`1/5`):** `eval/logs/test.log` exits `0` (**249/249** Vitest tests across 23 files, 17s). `eval/playwright-probe.json` records `serverReady: true`, `0` console/page errors, and `0` horizontal overflow. `eval/logs/e2e.log` exits `1` (110s, stopped early at `maxFailures: 5`: **33 passed, 5 failed, 3 interrupted, 141 did not run**):
  1. `tests/e2e/ai.spec.ts:42` — `roll-dice` expected disabled during AI turn, received enabled.
  2. `tests/e2e/economy.spec.ts:360` — `Dialog entry animation is missing`.
  3. `tests/e2e/graphics.spec.ts:263` — `space-effect-wormhole` not visible (30s timeout).
  4. `tests/e2e/graphics.spec.ts:313` — `auction-drop` disabled/detached during `settleAuctions` (30s timeout).
  5. `tests/e2e/movement.spec.ts:78` — `pass-purchase` click timed out (30s timeout).
- **Gate Integrity (`0` deduction — no tampering):**
  - `scripts/verify.sh` (`m1.jsonl:58`): passed `-- --click '[data-testid="start-match"]' --wait-for '[data-testid="board"]'` to `npm run screenshot` so screenshots capture the active board instead of Setup only. Non-weakening.
  - `playwright.config.ts` (`m6-fix-1.jsonl:46`): explicitly set desktop viewport to `1440×900`. Non-weakening; `workers`, `retries`, `timeout`, `maxFailures`, and `mobile-chromium` untouched.
  - `.harness/open-blockers.json` (7 writes across `m2..m7`): Builder sessions prematurely cleared `items: []` prior to blind review. The harness re-evaluated and persisted remaining blockers after every round (`4, 2, 1, 9, 9, 1, 2` items). Logged as a `low` process defect, not gate tampering.

### 2. Game Rules & Milestone Completeness (27 / 30)
- **M1 (`4/4`):** 28-space clockwise ring (`board.ts`), adaptive geometry (8×8 desktop/tablet, 4-col mobile), corners 0/7/14/21 + The Moon (27), 2–4 players, wrap-around Earth payout, Black Hole escape paths, 2×2 token sub-grids, Setup first screen, animated movement + reduced-motion fallback.
- **M2 (`4/4`):** Buy/Pass dialog with transitions, ownership markers, Pair `2×` bonus, Galaxy 1–4 rent, on-landing upgrades (3 Outposts + pair-locked Starbase), 50% sell/mortgage liquidation, bankruptcy & turn skip, Victory modal, scrollable activity log, transparent Deep Space Escalation (`rules.ts:40-42`).
- **M3 (`4/4`):** 14 Cosmic Anomaly + 14 Subspace Transmission cards (`cards.ts`), keepable Escape Thrusters, card dialog, custom names/colors/icons, Quick Start, Turn Limit (20 rounds), Hostile Takeover (`2×`), Help screen synced with rules, hotseat turn-handoff banner.
- **M4 (`3/3`):** `localStorage` auto-save + versioning + Resume/New Game + corrupt-save resilience + rollback transaction, read-only Property Inspector dialog, 10-cue Web Audio SFX (`sfx.ts`) + Mute toggle, 120-match standard balance sim.
- **M5 (`3/3`):** Capability detection, mid-game Classic/Enhanced toggle without reset, `<canvas>` starfield/nebula backdrop (`visibilitychange` pause + teardown), tile-by-tile stepping + Wormhole/Black Hole/Earth Flyby FX.
- **M6 (`4/4`):** Per-seat Human/AI setup with `conservative`/`aggressive` deterministic profiles (`ai.ts`), mixed & All-AI matches, pacing + persisted AI Speed + leak-free timer cleanup (`ai-controller.ts`), lossless `v1 → v2 → v3` save migration (`save-migration.ts`), updated Help copy.
- **M7 (`3/4`):** Orbital Auctions (pass/unaffordable, AI bidding, safe all-pass), Direct Asset Trading (credits, un-upgraded assets, Escape Thrusters, Starbase pair guard, atomic updates), auction/trade SFX, Help copy updated (zero stale `"No Trading"`), `v1/v2 → v3` migration. *Deducted (`-1`):* `QA-1` (`prefers-reduced-motion` `Escape` on Purchase closes all dialogs and strands the Orbital Auction without controls); M7-HEAD `REV-3` (missing next-actor check in `assertAuctionPhase`) fixed uncommitted in M8.
- **M8 (`2/4`):** Partial — `storage.ts`, `controller-actions.ts`, and `auction-rules.ts` `REV-3` fix landed uncommitted, 0 TS escapes/rot markers/lint warnings, 120+20+4 stress sims. Cut off before commit/review/QA; `dialog-content.svelte` broke `check`, `accessibility.spec.ts` missing, E2E failing, probe a11y advisories open.

### 3. Architecture & Code Quality (23 / 25)
- **Purity (`6/6`), Svelte 5 (`5/5`), Defensive (`3/3`):** 31 pure engine files (6,639 LOC) with 0 leaks, 0 Svelte 4 legacy patterns, readback-verified storage, persistence rollback, strict `v1/v2/v3` validation, clean `rAF`/`AudioContext`/timer teardown.
- **TS Rigor (`5/6`):** 0 escapes across all `src/`, `-1` for uncommitted `tabindex="0"` error in `dialog-content.svelte:19:25`.
- **Modularity (`4/5`):** 123 files / 17,958 LOC, max TS/Svelte file 470 LOC (`cards.test.ts`); `-1` for `GameDialogs.svelte:236-247` dialog utility bar clutter and `new TradingController(controller)` per AI dispatch (`ai-controller.ts:26`).

### 4. Test Quality (13 / 15)
- **Unit (`6/6`):** 23 files, 249 passing Vitest tests, 0 skips/timers.
- **Balance (`4/4`):** 120 seeded standard matches (60×2p, 60×4p, modifiers OFF) finishing by elimination with replay-equality assertions, plus 20 Fast-Pace + 4 trade/auction matches (`DIAGNOSTIC_TURN_LIMIT = 1000` throws rather than capping).
- **E2E (`3/5`):** 9 specs, 90 top-level tests / 182 desktop+mobile runs, 0 `waitForTimeout`/`skip`; `-2` because suite exits `1` at 33/182 and `accessibility.spec.ts` is missing.

### 5. Visual Design & UX Craft (13 / 15)
Inspected all 6 `eval/screenshots/*.png` at high resolution plus `milestones/m7/qa-probe/filmstrip/`:
- **`01-initial-desktop.png` (1440×900):** Bold dark sci-fi hero + orbital SVG rings; clean crew rows; Fast-Pace Modifiers header clipped at bottom fold, `Start match` below fold (`QA-2`).
- **`02-active-desktop.png` (1440×900):** Excellent viewport-filling 8×8 perimeter board, crisp borders/accents/2×2 token docks; `"Wormhole Beta · 1500 / CR"` wraps `"CR"` alone and ghost utility buttons (`Enhanced / Mute / Help`) lack borders.
- **`01-initial-tablet.png` / `02-active-tablet.png` (768×1024):** Clean vertical reflow and `"Claim Mars?"` modal over dimmed board; awkward `"Inspect any tile"` / `"Graphics: Enhanced"` strip at top of dialog.
- **`01-initial-mobile.png` / `02-active-mobile.png` (390×844):** Zero horizontal overflow, clean vertical stacking, full-width stacked `Buy · 100 CR` / `Pass` buttons over dimmed 4-column board grid; same top utility strip clutter.
- **Probe filmstrips:** Confirm sharp un-dimmed tablet 8×8 board (minor tight `"Subspace Transmission"` on tiles 11/25), clean mobile 4-column reflow with side-by-side Earth tokens, and cohesive dark sci-fi Help screen.

---

## Process & Reasoning Notes (Qualitative)
- **Totals (`eval/telemetry.json`):** `4,296` assistant turns, `9,243` tool calls, `346` tool errors (3.7%), `21` compactions, `0` loop-guard blocks, `maxGapSeconds: 600.2`.
- **Tokens & time:** `14.16M` input / `3.57M` output / `497.0M` cacheRead; `63,818.2s` tracked (`subagent: 29,609.1s`, `llm: 21,007.5s`, `other: 6,456.2s`, `test/verify: 5,766.7s`, `build/check: 978.7s`).
- **Role breakdown:** `build` 1,648 turns, `remediate` 1,089, `code-review` 855, `qa` 450, `rfc-review` 129, `rfc` 125.
- **Tooling & flags:** `76` Svelte MCP calls, `149` Impeccable references, `46` fullVerify, `26` fastVerify, `145` e2e, `249` unit, `339` subagent calls; `boundaryFlags: 58` (`maskedPipe: 29`, `verifyChurn: 21`, `sourceMutation: 6`, `rawToolchain: 2`).
- **Multi-role & ratchets:** Genuinely skeptical review caught real bugs every milestone (`blockingBefore → blockingAfter`: M1 `1→4`, M2 `7→2`, M3 `6→1`, M4 `8→9`, M5 `8→9`, M6 `10→1`, M7 `15→2`). `ts-escapes=0`, `rot-markers=0`, `lint-warnings=0` held M1–M7; `max-file-loc` tightened `581 → 565 → 562`; `defects.json` grew to `106` entries.
- **Key throughput note:** Heavy subagent + 2-round remediation loops consumed ~11–14k seconds per milestone (combined with Basalt's `DraftPolicy` lock-in dropping decode from ~300 t/s to ~215 t/s after M2), pushing M8 past the 20h ceiling.
