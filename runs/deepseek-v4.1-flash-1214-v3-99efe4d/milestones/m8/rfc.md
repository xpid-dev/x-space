# Milestone 8 RFC — Hardening, Refactor & v1.0 Stabilization

## Goal & Non-Goals
**Goal:** Ship a leak-free, a11y/mobile-clean, zero-debt `v1.0`: decompose oversized modules, drive all ratchet metrics to 0 (and reduce max file LOC below the observed baseline `373`, not merely `450`), verify resource teardown, and prove 100+ deterministic mixed matches + full save-migration matrix.
**Non-Goals:** No gameplay/rule/curve/pricing changes, no schema bump (stays v3), no new runtime deps, no visual redesign, no new screens/routes, no weakening of prior tests or `defects.json`.

## Key Types & Contracts
- **Public barrels stay stable:** extracted engine/store modules re-export previous symbols so existing imports and tests need no churn.
- **Simulation options:** extend `simulateMatch(seed, count, options?)` / `simulateAiMatch(seed, seats, options?)` with optional `modifiers?: Partial<GameModifiers>` (defaults remain all-OFF); results keep current fields and add no nondeterminism.
- **Action bridge:** extract store action logic behind a plain `GameActionBridge` interface (`getState`, `actionState`, `addLog`, `logEvent`, `commit`, `logger`) used by `gameActions.ts`; `game.svelte.ts` keeps method names/behavior identical.
- **Audio lifecycle:** `sfx.ts` exposes `stopAllVoices()`/`shutdownAudio()` (idempotent; close + null context) and `resetAudioSession()` (cancels pending cues without closing the reusable singleton); store resets call `resetAudioSession`, app teardown calls `shutdownAudio`.
- **Schema contract unchanged:** `SAVE_SCHEMA_VERSION === 3`; `parseSave` only accepts v1→v2→v3 chain; invalid/truncated/future/corrupt payloads return `null`; `loadSave` clears invalid key and never throws.

## Files to Create / Modify
- **Engine split (pure):** `cardCatalog.ts` (types + definitions/accessors) ← `cards.ts`; `economyPricing.ts` (rent/upgrade/mortgage/ownership helpers) ← `economy.ts`; `aiChoices.ts` (per-phase choosers + liquidation ordering) ← `ai.ts`. Keep `cards.ts`/`economy.ts`/`ai.ts` as public barrels/turn-execution. Keep `ai.ts` free of Svelte/DOM/storage.
- **Stores split:** `gameActions.ts` ← roll/choice/buy/upgrade/takeover/card/liquidation/endTurn wrappers from `game.svelte.ts` (target ≤300 LOC); `logEvents.ts` ← `describeEconomyEvent` from `log.ts`; `sfx.ts`/`audio.svelte.ts` lifecycle hooks; wire cleanup in `game.svelte.ts` resets and `+page.svelte` teardown.
- **Component split:** `TileBadges.svelte` ← markers/style from `SpaceTile.svelte`; `cueMotion.ts` ← anchor/cue-frame math from `EventEffects.svelte`; `SetupRoster.svelte` ← roster/seat editor from `SetupScreen.svelte`; `HelpBody.svelte` ← sections markup from `HelpScreen.svelte`; audit `TokenLayer`, `InspectorContent`, `GameHud`, `TradeDialog`, `AuctionDialog`, `LiquidationDialog`, `VictoryModal`, `ActionDialog` for a11y/overflow/teardown fixes.
- **Tests split/add:** split `modifiers.test.ts`, `liquidation.test.ts`, `cards.test.ts`, `economy.test.ts` (all <373 LOC) with shared helpers; add `hardeningStress.test.ts`, `saveRecovery.test.ts`, `audioLifecycle.test.ts`, `tests/e2e/hardening.spec.ts` (mobile/dialog a11y + rapid reset/mode-toggle flows) reusing `helpers.ts`; keep fixtures for v1/v2.

## Invariants & Edge Cases
- **No domain duplication:** UI/help copy must call engine helpers (`upgradeCost`, rent, fees, modifiers); delete dead helpers/unused imports/stale comments. Zero `any`, `@ts-ignore`, `biome-ignore`, `TODO/FIXME/HACK/XXX`, lint/check warnings.
- **Actor identity:** use `activeActorId` in every lock/AI/restore/simulation/HUD path; never raw `currentPlayerIndex` for auction/trade review.
- **Defect protection:** locked `ActionDialog` keeps `preventBodyPointerEvents={!locked}` / `trapFocus={!locked}` and header pointer events; `.game-header.ai-turn` z-60; turn banner reserves constant slot; Earth Flyby cue layer z-70 above modals; roster labels `white-space: nowrap`/no ellipsis; tile labels clear of 2×2 token grid/ships.
- **Migrations:** v1/v2 lossless; v3 pending auction/trade invariants validated; future schema (`4+`), truncated JSON, non-object, wrong types, invalid phase/null-contradictions, blocked storage all fail closed without throwing or deleting unrelated keys.
- **Lifecycle:** every `$effect` returns cleanup for rAF, observers, media queries, window/document listeners, Web Animations (`onfinish=null; cancel()`), timers, and `aiTurn.cancel()`; AudioContext is a single reusable instance with voices disconnected on end/mute/reset and fully closed on shutdown; rapid New Game / Help / graphics toggles / mid-AI-turn unmount leak nothing.
- **Motion/a11y:** all M1–M7 animation paths honor `prefers-reduced-motion` (no WAAPI/rAF motion, instant settle); dialogs trap/restore focus, have titles/descriptions/labels; all interactive controls ≥44×44px on mobile; zero horizontal overflow at 1440×900, 768×1024, 390×844.
- **Test determinism:** no `waitForTimeout`/`sleep`/wall-clock timers in tests; use `expect.poll`, seeded RNG, injected factories, and test seams. E2E must have zero `pageerror`/`console.error`.

## Verification Plan
1. **Unit stress:** 100+ seeded matches spanning 2/3/4 players, mixed Human/AI profiles, all Fast-Pace Modifiers, auctions and trades — assert termination (no transition-limit hit), non-null elimination/turn-limit winner, finite nonnegative credits, no NaN/negative balances, no deadlock and deterministic replay equality.
2. **Migration/recovery:** table-driven tests for concrete v1/v2 fixtures, all v3 phases (including pending auction/trade), corrupt/truncated/future-version/null/array/empty payloads, storage read/write/remove throw paths; assert no throw, correct clear behavior, browser reload path for v2 fixture remains green.
3. **Lifecycle & a11y:** fake AudioContext factory tests (close exactly once, voices disconnected, pending cleared, mute/reset safe); Playwright `hardening.spec.ts` drives Setup, Board, Buy/Upgrade/Card/Auction/Trade/Liquidation/Help/Inspector/Victory on desktop/tablet/mobile, checks touch target sizes, focus/ARIA, reduced-motion (no animation/WAAPI), rapid mode/reset flow with zero errors, plus all 7 `defects.json` commands.
4. **Gates:** run `check-test-determinism.mjs .`, `check-arch-boundaries.mjs .`, `check-ratchet.mjs check .` (all exit 0; ratchet baseline locked at 0 escapes/rot/lint and max LOC <373), then `npm run verify` bare; inspect `.impeccable/review/{desktop,tablet,mobile}.png` once against `docs/DESIGN-BRIEF.md`, fix and re-check only if needed, then commit locally.
