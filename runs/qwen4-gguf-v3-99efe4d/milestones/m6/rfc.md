# RFC — Milestone 6: AI Opponents & Save Migration

## Goal & Non-Goals
**Goal:** per-seat Human/AI configuration in Setup; pure deterministic AI engine (`src/lib/engine/ai.ts`); view-layer AI turn controller with pacing, persisted AI Speed, RM instant-stepping, leak-free timers, control locking; persistence schema **v1 → v2** with lossless migration; Help + Vitest + Playwright updates.
**Non-Goals:** no trading/auctions (M8), no board/economy formula changes, no new dependencies, no changes to graphics/motion systems, ratchet ceilings hold (ts-escapes 0, rot-markers 0, max-file-loc 815, lint-warnings 0).

## Key Types & Contracts
- `src/lib/engine/ai.ts` (pure, no Svelte/DOM/storage):
  - `type AiController = "human" | "ai"`; `type AiProfile = "conservative" | "aggressive"` (≥2 profiles diverge on identical states; thresholds table-driven so divergence is testable).
  - `SetupPlayer` + `Player` gain `controller`/`aiProfile` (defaulted `"human"`/`"conservative"` in `createGame` so old fixtures keep passing).
  - `type AiAction` = union `{kind:"roll"} | {kind:"buy"} | {kind:"pass"} | {kind:"build", tier} | {kind:"declineUpgrade"} | {kind:"acceptTakeover"} | {kind:"declineTakeover"} | {kind:"endTurn"} | {kind:"escape", via:"thrusters"|"fuel"|"roll"} | {kind:"liquidate", sell:{index}|mortgage:{index}} | {kind:"bankrupt"}` — every variant maps 1:1 onto an existing store action; AI **never** mutates `GameState`.
  - `chooseAiAction(state): AiAction` (landing/upgrade/takeover/roll/end-turn decisions, pure, profile-parameterized, no RNG needed — decisions are deterministic; RNG stays with the engine's dice).
  - `chooseLiquidationAction(state): AiAction` (sell lowest-sell-value upgrade → mortgage lowest-price → bankruptcy only when strictly necessary).
- `src/lib/stores/ai-controller.svelte.ts`: factory `createAiTurnController(deps)` (mirror graphics.svelte.ts pattern) — observes `gameStore`; when active pilot is AI and screen==="board" and no winner, drives the turn via store actions with scheduled delays (Normal ≈1.1s / Fast ≈350ms per beat; RM ⇒ 0ms instant). Single owned `setTimeout` handle; `stop()` clears it; every path (endTurn, resetToSetup, new match, victory, resume load) funnels through `stop()`. Exposes `aiActive` (drives UI lock) + `stepOnce()` seam for tests.
- Persistence (`persistence.ts`): `SAVE_VERSION = 2`, write key `SAVE_KEY_V2 = "x-space.save.v2"`; boot falls back to legacy `"x-space.save.v1"`, `migrateSaveV1toV2(envelope)` injects `controller:"human"`/`aiProfile:"conservative"` per seat, then re-saves under v2 (leaves v1 key until first autosave overwrites). `migrate(v1): v2` exported pure for unit tests. AI Speed pref: independent key `AI_SPEED_KEY = "x-space.ai-speed.v1"` (never bumps match envelope — same rule as mute/graphics).

## Files to Create / Modify
- **Create:** `src/lib/engine/ai.ts` + `ai.test.ts`; `src/lib/stores/ai-controller.svelte.ts` + `ai-controller.test.ts` (fake scheduler, no real timers); `src/lib/components/setup/AiSeatControls.svelte` (per-seat Human/AI + profile select w/ tooltip); `tests/e2e/ai-opponents.spec.ts`; `tests/fixtures/legacy-v1-save.json`.
- **Modify:** `engine/types.ts` (Player/SetupPlayer fields), `engine/game.ts` (`createGame` defaults), `stores/persistence.ts` (v2 + migration + AI_SPEED_KEY), `stores/game.svelte.ts` (startMatch passes controller data; resetToSetup stops controller; `aiActive` guard blocks human actions mid-AI-turn), `routes/+page.svelte` wiring, `components/setup/SetupScreen.svelte`, `HudPanel.svelte` (AI Speed toggle, 44px coarse floor), `dialogs/HelpDialog.svelte` (AI section), `stores/test-seam.ts` (expose `aiActive`, `getAiSpeed`, `setAiSpeed` maybe), `tests/e2e/support.ts` (`waitForAiTurns()` polling seam — never sleeps), `persistence.spec.ts` (migration E2E).
- Boundary note: keep `game.svelte.ts` well under 815 lines by keeping all AI pacing in its own module.

## Invariants & Edge Cases
- Engine purity: `ai.ts` imports only `types/economy/game/board` — verified by existing boundary check; no `Math.random` in decisions (dice remain the engine's injected RNG).
- Human lock: while `aiActive`, roll/endTurn/dialog buttons are `disabled` and store actions no-op for humans (guard by `aiActive` flag, not just phase — dialogs open mid-AI must not be human-dismissable).
- Teardown: New Game, resume load, resetToSetup, and victory each `controller.stop()`; speed toggle cancels + reschedules in-flight beat; no double-scheduling when store state changes twice quickly (single handle + re-arm).
- Migration: v1 fixture loads losslessly (credits, positions, log, decks, modifiers, pending decision/phase preserved); corrupt/truncated/v3+ saves still decay silently; resume prompt works for both keys; v2 write never downgrades.
- All-AI: must reach elimination or round cap deterministically; no deadlock when AI is in liquidation (controller must resolve liquidation dialogs too).
- Do not regress: QA-1/2/8 layout defects, touch-floor defect, graphics RM semantics, `waitForAutosave` reload race, trail-clone attribute stripping.

## Verification Plan
- **Vitest `ai.test.ts`:** every `AiAction` branch; conservative vs aggressive diverge on ≥3 canonical states (rich-poor cash buffer, pair completion, takeover affordability, fuel-vs-thrusters); liquidation ordering (sell-first, bankruptcy last); determinism (same state ⇒ same action).
- **Vitest `ai-controller.test.ts`:** fake scheduler asserts pacing order, `stop()` cancels, speed toggle re-arms, RM instant; no orphan handles after reset.
- **Vitest persistence:** legacy v1 JSON fixture (check in full game: log, decks, modifiers, open buy decision) → migrated v2 equals expected; round-trip v2; corrupt/future-version rejection unchanged.
- **Vitest sim:** headless Human-vs-AI and All-AI standard matches to completion — zero crashes, no deadlock, termination within existing TURN_LIMIT/elimination rules; both profiles diverge in aggregate play.
- **E2E (desktop 1440×900 + mobile 390×844):** seed v1 save → reload → resume lossless (assert credits/positions); start mixed match with AI seat → `waitForAiTurns()` sees AI roll+buy via activity log/state, zero console errors; AI Speed toggle persists across reload; mid-AI-turn New Game → zero errors, no stuck timers (`aiActive` false); All-AI match runs to at least one completed AI round.
- **Gates:** `npm run verify` bare; screenshot subagent review vs DESIGN-BRIEF (Setup AI controls, HUD toggle, touch floor).
