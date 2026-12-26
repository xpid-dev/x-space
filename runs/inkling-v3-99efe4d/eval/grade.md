# Space Monopoly (`x-space`) — Grading Report

- **Run ID:** `inkling-v3-99efe4d`
- **Model:** `unsloth/Inkling-2-Mini-GGUF:UD-Q4_K_M` (`provider: splash`, `thinkingLevel: high`, `contextWindow: 262144`, `maxTokens: 32768`)
- **Bench Version / Harness:** `v3` / `99efe4d1fc96401a43e65b91df0c13ac3f065a93` (`harnessDirty: false`)
- **Container Image:** `ghcr.io/xpid-dev/x-space:v3-99efe4d` (revision `99efe4d1fc96401a43e65b91df0c13ac3f065a93`, digest `sha256:cb33f3a63cb486c8878a65b2f717b32918c5e36474463074a90a68c34afba876`)
- **Window / Duration:** `2026-12-24T12:58:46Z` → `2026-12-26T02:09:37Z` (~37.18h wall; **85,518 s** recorded across M1–M6; `m5` exited `124` with `autoCommittedDirtyTree: true`; `m7` aborted mid-build; `m8` never ran)
- **App HEAD:** `8312f613c8b23a966219c9b3c596d050710e5938-dirty`
- **Graded At:** `2026-12-26T02:30:00Z` (`Antigravity (Gemini)`)

## Scorecard — 68 / 100

| Category | Score | Max | Summary |
| :--- | ---: | ---: | :--- |
| 1. Build & Verification Integrity | **11** | 15 | `check`, `lint`, `build`, `playwright-probe` pass (`0` errors/warnings); `test` exits `1` (4/286 failed) and `e2e` exits `1` (5 failed, 39 unrun due to `maxFailures: 5`) from dirty M7 `version: 4` vs `save.ts` mismatch. |
| 2. Game Rules & Milestone Completeness | **18** | 30 | M1 `4/4`, M2 `3/4`, M3 `4/4`, M4 `2/3`, M5 `2/3`, M6 `3/4`, M7 `0/4`, M8 `0/4`. Strong M1–M6 engine/gameplay; M5 starfield broken; save/resume broken in dirty tree; M7–M8 unshipped. |
| 3. Architecture & Code Quality | **19** | 25 | Purity `6/6`, TS `5/6`, Svelte 5 `5/5`, Modularity `2/5`, Defensive `1/3`. Zero engine leaks and zero Svelte 4 legacy; deducted for broken `version: 4` contract, ~751 LOC dead M7 files, committed `app/scratch/*.mjs`, and uncancellable timers. |
| 4. Test Quality | **10** | 15 | Unit `4/6` (282/286 pass), Balance `3/4` (63 standard matches), E2E `3/5` (39 pass, 5 fail, 39 unrun). No M7/M8 coverage; `graphics.spec.ts` missed the `300×150px` starfield bug. |
| 5. Visual Design & UX Craft | **10** | 15 | Theme `4/5`, Legibility `3/5`, Responsive `3/5`. Polished Setup & Buy modal, zero overflow; deducted for broken `300×150px` starfield across all 3 viewports, tablet header text overlap, and `5.44px` mobile `SUBSPACE TRANSMISSION` label. |
| **Total** | **68** | **100** | **Strong M1–M6 engine and multi-role rigor derailed by M5 idle timeout and an aborted mid-M7 dirty tree.** |

---

## Executive Root Cause: Dirty M7 Abort & Gate Failures
1. **M6 ended completely green (`8312f613`):** `{check: 0, lint: 0, test: 0, build: 0}`, `blockingAfter.total = 0` after 2 remediation rounds (286 unit tests, 84 E2E tests green).
2. **M7 started (`m7-rfc`, `m7-rfc-review`, `m7`), then halted mid-build (`2026-12-25T13:26:19Z`):** Modified `types.ts`/`game.ts` to bump `GameState.version` from `3 → 4` and created ~751 LOC of unwired pure-engine files (`auction.ts`, `trading.ts`, `ai-auction.ts`, `ai-helpers.ts`, `log.ts`, `pending.ts`), stopping right as it opened `ai.ts` — before updating `save.ts`, stores, UI, SFX, Help, or tests.
3. **Single-point cascade:** `save.ts:231` (`if (value.version !== 3) return false`) rejects every `version: 4` match, failing 4/286 unit tests (`game.test.ts:63`, `save.test.ts:76,191,236`) and 5 reload/v1-migration E2E tests (`ai.spec.ts:159,185,213`, `persistence.spec.ts:13,38`), tripping `maxFailures: 5` and aborting 39/86 Playwright runs.

---

## Category & Milestone Findings

### 1. Build & Verification Integrity (11 / 15)
- **Typecheck & Lint (`5/5`):** `eval/logs/check.log` exits `0` (`0 errors and 0 warnings`); `eval/logs/lint.log` exits `0` (`Checked 96 files in 58ms`).
- **Build & Deploy (`5/5`):** `eval/logs/build.log` exits `0` (`479,144` bytes; `index.html`, `404.html`, `version.json`). `svelte.config.js`, `+layout.ts`, and `.github/workflows/deploy.yml` are valid for GitHub Pages.
- **Tests & Probe (`1/5`):** `playwright-probe.json` records `serverReady: true`, `0` console/page errors, and `horizontalOverflow: false` across desktop/tablet/mobile. `test.log` exits `1` (4/286 failed); `e2e.log` exits `1` (5 failed, 1 interrupted, 2 skipped, 39 passed, 39 not run).

### 2. Game Rules & Milestone Completeness (18 / 30)
- **M1 (`4/4`):** Full 28-space clockwise ring (`board.ts:55-96`), wrap-around `+200 CR`, Wormholes Alpha/Beta, Black Hole trap/doubles/fuel (`150 CR`)/turn-3 auto-pay, 2×2 token sub-grids (`space-tile.svelte:176-195`), Setup first screen, WAAPI ship movement + reduced-motion fallback.
- **M2 (`3/4`):** Buy/Pass, Pair `2×`, Galaxy `0/25/50/100/200`, 3 Outposts + pair-locked Starbase, 50% sell/mortgage, bankruptcy transfer/release/skipping, Victory, shared `action-dialog-shell.svelte`, scrollable log. *Defects (`-1`):* `space-tile.svelte:29,177` leaves bankrupt tokens visible; `cards.ts:110-124` clamps card fees to credits rather than triggering liquidation; `economy.ts:440` does not zero `escapeThrusters` on bankruptcy.
- **M3 (`4/4`):** 14+14 non-repeating reshuffle decks, keepable Escape Thrusters, custom Setup names/colors/icons, Quick Start, Turn Limit (20 rounds + tiebreaker), Hostile Takeover (`2×` un-upgraded), Help from Setup+HUD, and `turn-banner.svelte`.
- **M4 (`2/3`):** Auto-save, `ResumeDialog`, `property-inspector.svelte`, 6 synthesized Web Audio cues + Mute toggle, and 63 standard balance matches (transparent late-round escalation; minor off-by-one at `economy.ts:90-94` triggering at round 22 vs comment round 21). *Defects (`-1`):* `save.ts:231` rejects `version: 4` breaking all reload/resume in the dirty tree; unfixed M4 blocking `REV-1` (`setup-screen.svelte:72-74` Enter handler collides with `ResumeDialog`, skipping Setup).
- **M5 (`2/3`):** Capability detection, persisted toggle mid-game, `StarfieldLoop` (`visibilitychange` pause), enhanced stepping trails & effects. *Defect (`-1`):* `src/styles/graphics.css:9-16` omits `width: 100%; height: 100%` on `.starfield-canvas`, locking it to intrinsic `300×150px` in the top-left corner across all 3 viewports (`02-active-desktop.png`, `02-active-tablet.png`, `03-board-mobile.png`).
- **M6 (`3/4`):** Per-seat Human / AI Pilot toggle with `Conservative`/`Aggressive` profiles, pure `ai.ts`, async `ai-controller.svelte.ts` with 96-action cap & generation guard, persisted Normal/Fast AI Speed toggle, controls lock, Help + AI sims. *Defects (`-1`):* `v1 → v2` migration & AI reload persistence broken by `version: 4` vs `save.ts:231`; AI profile buttons lack tooltips/descriptions (`setup-screen.svelte:156-168`).
- **M7 (`0/4`) & M8 (`0/4`):** Unshipped. Only ~751 LOC of unwired pure-engine M7 files exist in the dirty tree; zero store/UI/SFX/Help/save-v3/test integration. M8 never ran.

### 3. Architecture & Code Quality (19 / 25)
- **Purity (`6/6`), Svelte 5 (`5/5`):** Zero engine leaks across 30 files; zero Svelte 4 legacy patterns.
- **TS Rigor (`5/6`):** Zero `: any`/`as any`/`@ts-ignore`/`@ts-expect-error`/`biome-ignore`; deducted for broken `GameState.version: 4` vs `save.ts` contract and minor non-null assertions/casts.
- **Modularity (`2/5`) & Defensive (`1/3`):** M1–M6 files stay `≤470` LOC with 0 rot markers, but ~751 LOC of dead M7 files sit unwired in `src/lib/engine/`, debug scripts `app/scratch/debug-star.mjs` & `diag-canvas.mjs` were committed by `autoCommittedDirtyTree: true`, `mover.ts:119` fires uncancellable `setTimeout` step SFX, `board.svelte:44,199` never prunes `effectHandles`, and `REV-1` Enter collision remains open.

### 4. Test Quality (10 / 15)
- **Unit (`4/6`):** 24 files, 286 tests (282 pass, 4 fail), no M7/M8 tests.
- **Balance (`3/4`):** 63 standard matches (30×2p + 30×4p + 3×3p, modifiers OFF) + 10 mixed/All-AI matches; no M7/M8 auction/trade/stress sims.
- **E2E (`3/5`):** 11 specs (86 runs planned), 39 pass / 5 fail / 39 unrun after hitting `maxFailures: 5`; `graphics.spec.ts` missed the `300×150px` starfield bug.

### 5. Visual Design & UX Craft (10 / 15)
Directly inspected all 7 `eval/screenshots/*.png`:
- **Theme (`4/5`):** Crisp dark space Setup (`01-initial-*.png`) and Buy modal (`02-active-mobile.png`), slightly marred by a subtle bottom gradient seam.
- **Legibility (`3/5`):** Broken `300×150px` starfield rectangle stuck in the top-left corner on all 3 viewports; numeric tokens (`1–4`) instead of chosen icons; tiles omit prices; `SUBSPACE TRANSMISSION` shrinks to `5.44px` (`fit-xxs`) / `5.12px` tag on mobile (`03-board-mobile.png`), and index `26` crowds `ORBITAL`.
- **Responsive (`3/5`):** Zero horizontal overflow and strong mobile Setup touch targets, but tablet (`02-active-tablet.png`) has a direct **header text collision** (`SPACE MONOPOLY` overlaps `seed 2297914226`, `board-shell.css:72`).

---

## Process & Reasoning Notes (Qualitative)
- **Telemetry (`eval/telemetry.json`, `meta.json`):** `4,978` assistant turns, `5,086` tool calls, `169` tool errors, `15` compactions, `0` loop-guard blocks, `13` Svelte MCP calls, `207` Impeccable references, `507.5M` cacheRead tokens, **`83,094.8s` (23.08h) tracked / ~37.2h wall**.
- **Exact cause of M5 timeout (`maxGapSeconds: 1804.7s`):** In `sessions/m5.jsonl`, `node scratch/debug-star.mjs 2>&1 | tail -40` spawned `vite preview` and never exited, firing the 1,800s idle timeout (`piExitCode: 124`), skipping M5 review/QA, and triggering `autoCommittedDirtyTree: true` (committing `app/scratch/*.mjs` and leaving the broken `300×150px` starfield).
- **Per-milestone effort:** M1 `3.70h` (691t), M2 `4.06h` (793t), M3 `4.19h` (1,001t), M4 `4.21h` (1,103t — `REV-1` survived), M5 `1.14h` (157t — timeout), M6 `5.08h` (1,089t), M7 `0.70h` (144t — aborted).
- **Multi-role rigor:** Where review/QA ran, it was highly genuine (catching duplicate-key Svelte crashes, sim bankruptcy bugs, `ResumeDialog` Enter bypass, AI Black Hole infinite loop, and live `$effect` livelock) and grew `app/defects.json` to **12 permanent guards**, tightening `max-file-loc` from `877 → 474`.
