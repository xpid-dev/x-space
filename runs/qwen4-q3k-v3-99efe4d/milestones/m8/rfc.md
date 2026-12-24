# RFC — Milestone 8: Hardening, Refactor & Polish (pre-v1.0)

## Goal
Drive all ratchet metrics to their floors (ts-escapes 0, rot-markers 0, lint-warnings 0 — already at 0; max-file-loc 776 → ≤450 softFloor), decompose the 4 oversized modules, harden teardown/a11y/responsive behavior, and expand stress + migration coverage — with **zero regressions** across the 15 `defects.json` classes and all 295 unit / ~90 E2E tests.

## Non-Goals
- No new gameplay features (auction presets, trade history, spectator camera from M7 handoff are explicitly optional — skip unless nearly free).
- No save-schema change (stays v3); no engine rule changes; no new dependencies.
- No visual redesign — only fixes for real overflow/clipping/touch-target findings.

## Current State (verified)
- Files > 450 LOC: `stores/game.svelte.ts` 776, `engine/game.ts` 708, `stores/persistence.ts` 632, `engine/types.ts` 501. Everything else ≤ 328 (`TradeDialog.svelte`).
- Gates green: `check-ratchet.mjs check .`, `check-arch-boundaries.mjs .`, `check-test-determinism.mjs .` exit 0 (invoked bare from PATH — **not** in workspace `scripts/`). Lint/check clean, no `any`/escapes/rot markers in src.
- Stress: `ai-simulation.test.ts` runs 20 seeds × 3 seat configs; `simulation.test.ts` balance batches. Need 100+ mixed Human/AI matches with auctions & trading.
- Persistence tests already cover v1/v2/v3 migration, corrupt, future-version, tampered, private-mode. Gap: **truncated** payload and mid-auction/trade reload fixtures may be thin.

## Decomposition Plan (engine stays pure; no behavior change)
- `engine/game.ts` → extract property/economic actions (`buyProperty`, `passProperty`, `buildUpgrade`, `sellUpgrade`, `mortgage`, `liquidation`, takeover accept/decline) into `engine/actions.ts`; keep `createGame`, `rollDiceAndMove`, `endTurn`, `applyCardEffect` in `game.ts`. Re-export nothing silently — update imports in stores/tests.
- `engine/types.ts` → split `types.ts` into `types.ts` (core state/props) + `types-events.ts` (GameEvent union) if still >450 after trimming doc comments; types-only split is ratchet-safe.
- `stores/game.svelte.ts` → extract test seams (`#readSeam`, `#readSetupSeam`, `#diceRng`, forced-card seam) into `stores/seams.ts` (pure, no runes); keep class core ≤450. **Preserve** `start/rematch/resume/quit` + `commit`/`playSfx` seams exactly (E2E depends on them).
- `stores/persistence.ts` → split validators into `persistence-validate.ts` and migrations into `persistence-migrate.ts`; public API (`loadSave`/`writeSave`/`clearSave`/`browserStorage`) unchanged.

## New Tests / Coverage
- `engine/stress.test.ts`: 100+ seeded matches (mulberry32, fixed seed list ≥ 100), mixed seat configs (human/conservative/aggressive), Fast-Pace on/off; assert no throw, no negative/NaN credits, no deadlock within MAX_ROLLS, deterministic replay (same seed ⇒ identical event log). Telemetry must show auction **and** trade paths exercised.
- `persistence.test.ts` additions: truncated JSON payload, v3-with-corrupt-auction/trade fields, mid-auction save → reload resumes with dialog state intact.
- `tests/e2e/hardening.spec.ts`: (a) pageerror/console.error listeners active in **every** spec flow (extend `helpers.ts`); (b) teardown probe — start AI match, unmount/quit mid-AI-turn, assert no orphan timers/rAF (instrument `window` counters via init script); (c) dialog sweep: open each of the 11 screens/dialogs at 1440×900, 768×1024, 390×844 (viewport override inside desktop/mobile projects to avoid a third Playwright project), assert zero horizontal overflow, touch targets ≥44px on mobile, focus trapped in dialogs, ARIA names present.
- `prefers-reduced-motion`: verify via emulated media in E2E + CSS audit that animations degrade to instant.

## Invariants & Traps
1. **Engine purity** — new `actions.ts`/`seams.ts` must not import svelte/DOM (arch-boundary checker enforces; seams file must stay DOM-free since it reads query strings via injected globals only as today).
2. **E2E seams** — `?dice=`/`?setup=` URL seams and `seat-ai-N`/`profile-N` test ids are contract; never rename.
3. **Ratchet** — after decomposition run `check-ratchet.mjs update` only if metrics improved; never raise baseline. max-file-loc must land ≤450.
4. **Defect classes stay green** — especially auction-log-list-price (log.ts pure), trade-with-ai-e2e, dialog-exit-transition (`[data-state="open"]` matching only), mobile-resume-overflow.
5. **Teardown** — `ai.svelte.ts` `#timer`, `TurnBanner` exit/hide timers, `Starfield` rAF+visibilitychange listener, sfx `AudioContext` singleton: every `$effect`/`onDestroy` must clear its own handles; quit/reset must cancel in-flight AI timers via generation bump (`#bumpGeneration` already exists — reuse).
6. Build before E2E (stale preview manifest); no timers in E2E waits; state-based waits only.

## Verification Plan
1. `npx vitest run` (all unit suites incl. new stress) → deterministic, < ~5 min.
2. `check-test-determinism.mjs .`, `check-arch-boundaries.mjs .`, `check-ratchet.mjs check .` → exit 0.
3. `npm run verify:fast` during iteration; final bare `npm run verify` once before commit.
4. One `run_subagent` screenshot pass (≤10 images: desktop/tablet/mobile) vs `docs/DESIGN-BRIEF.md`; fix findings; re-shoot only if changed.
5. Commit all M8 changes locally with a clear message.