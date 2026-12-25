# Milestone 6 Handoff — Autonomous AI Opponents & Schema v2

## Architecture map
- **Pure AI engine**: `engine/ai.ts` (`AI_STRATEGIES`, `AiAction`, `chooseAiAction(state, rng)`, `fallbackAiAction`, `applyAiAction`) — zero Svelte/DOM/storage imports (guarded by `ai.test.ts` reading `./ai.ts?raw`); uses canonical engine helpers only. `engine/aiSimulation.ts` runs headless mixed/All-AI matches.
- **Seat model**: `engine/types.ts` adds `SeatController` / `AiProfile` and `controller`/`aiProfile` on setup + player; `engine/setup.ts` owns `SEAT_CONTROLLERS`, `AI_PROFILES`, labels/descriptions, `normalizeSeatMetadata`. `engine/game.ts` normalizes seats on `createPlayers`; `stores/restore.ts` `configFromState` unifies run/rematch config.
- **Persistence v2**: `stores/saveMigration.ts` (`SAVE_SCHEMA_VERSION = 2`, `migrateV1ToV2`), `stores/saveFields.ts` (`parseSeatMetadata` strict validator), `stores/saveSchema.ts` re-exports version; `persistence.test.ts` + `tests/e2e/ai.spec.ts` share `tests/fixtures/legacyV1Save.ts`.
- **AI controller**: `stores/aiPrefs.ts` (`x-space:ai-speed`, Normal 800 / Fast 220 / Instant 0 ms, reduced-motion forces instant without overwriting stored speed); `stores/aiTurn.svelte.ts` (`AiPrefsStore` singleton `aiPrefs`, `AiTurnController` singleton `aiTurn`, generation-counted cancel/sync, `executeStoreAction`); `stores/actionGuard.ts` pure `isAiTurnLocked(state)`.
- **Store lock + pacing**: `BoardScreen.svelte` `$effect` calls `aiTurn.sync()` and returns `aiTurn.cancel()`; `game.svelte.ts` `runAiAction()` sets private `#aiControlled` bypass around one mutation, while `actionState()` rejects human calls (`isAiTurnLocked && !#aiControlled`). `gameLog.ts` extracted log writer purely for the 450-LOC ratchet.
- **UI**: `hud/SeatControllerPicker.svelte` (Human/AI + strategy + description), `hud/AiSpeedToggle.svelte` (`Speed: Normal/Fast`, under reduced motion `Instant · <stored>`), `hud/HelpAiSection.svelte` (body-only; Help nav must stay exactly 7 links). `GameHud`/`Board` expose `data-active-controller`, `data-ai-profile`, `data-ai-busy`; all action dialogs receive `locked` → `data-ai-locked` and disabled buttons.
- **Scrim/header fix**: `ActionDialog` passes `preventBodyPointerEvents={!locked}` / `trapFocus={!locked}` so body scroll-lock cannot trap header clicks; `.game-screen` screen-fade no longer uses `fill-mode: both` (residual transform/opacity stacking context would cover the z-60 header above z-50 overlay); `.game-header.ai-turn` z-60.

## Invariants & gotchas
- Seat invariant: human ⇒ `aiProfile === null`; ai ⇒ non-null profile; enforced leniently by `normalizeSeatMetadata` at engine/save boundaries and strictly by `parseSeatMetadata`. Legacy v1 fixtures normalize both seats to Human.
- `startGame()` clears `diceQueue`; E2E must call `queueDice()` after the board mounts (and before the Normal 800 ms first AI step).
- `chooseAiAction` must never duplicate costs/rents; use `upgradeCost`, `upgradeBlockReason`, `ownsPair`, `ownedGalaxiesCount`, `mortgageValue`, `upgradeSellValue`, `getSpace`, `BLACK_HOLE_FUEL_COST`, `HOSTILE_TAKEOVER_MULTIPLIER`. `applyAiAction` throws if a fallback cannot advance a phase — keep phase coverage in `ai.test.ts`.
- Only `aiTurn.sync()` schedules timers; keep it idempotent + generation-invalidated. Any new screen transition/reset/load must still cancel via unmount effect or `aiTurn.cancel()`; never stack `setTimeout` outside the controller.
- Do not put an AI nav entry in HelpScreen (E2E contract: 7 links). Do not weaken `ActionDialog` locking or header pointer events; `defects.json` has permanent `REV-3-ai-turn-dialog-lock`.
- Ratchet ceilings: ts-escapes 0, rot-markers 0, lint warnings 0, max-file-loc ≤450 (`cards.ts` 447, `economy.ts` 442, `game.svelte.ts` 424, `SpaceTile.svelte` 417, `EventEffects.svelte` 404, `SetupScreen.svelte` 402, `HelpScreen.svelte` 399, `GameHud.svelte` 398, `ai.ts` 338, `aiTurn.svelte.ts` 187).
- Test TypeScript has no Node type surface: use `?raw` (e.g. `ai.ts?raw`) or TS fixtures, not `node:fs`/JSON imports. No timing waits in E2E; use settled state / `window.__xSpaceTest`.
- Setup controls must stay ≥48px min-height/min-width because the setup entry scale (0.985) shrinks exact 44px targets below the 44px layout assertion.

## Test seams & gates
- Test hook `window.__xSpaceTest`: `forceDice`, `clearDice`, `loadState`, `getAiState()` (`activeController`, `activeProfile`, `locked`, `busy`, `pending`, `pendingPhase`, `storedSpeed`, `effectiveSpeed`), `setAiSpeed()`, `cancelAi()`.
- Data attrs: setup `seat-controller-*`, `seat-controller-human-*`, `seat-controller-ai-*`, `ai-profile-*`, `ai-profile-description-*`; board/HUD `ai-pilot-badge`, `ai-speed-toggle` (`data-ai-speed`, `data-effective-ai-speed`, `data-reduced-motion`), dialog `data-ai-locked`; board phase/active attrs unchanged.
- Unit: 20 files / 190 tests — new `engine/ai.test.ts`, `engine/aiSimulation.test.ts`, `stores/aiTurn.test.ts`; `persistence.test.ts` v1→v2 migration block (13 tests).
- E2E: `tests/e2e/ai.spec.ts` (6 tests × 3 viewports): mixed seat setup + real AI turn, locked dialog + usable header/New Game, All-AI auto-advance + timer cancel, speed persistence/reduced-motion instant, v1 fixture lossless migration + v2 resave, Help AI copy + 7-link nav. Full `npm run verify` passed (check, lint, 190 unit, build, 150 E2E, screenshots).
- Screenshot alternative: `npm run screenshot -- --click '[data-testid="start-game"]' --wait-for '[data-testid="hud"]' --out .impeccable/review-board` (delete non-ignored extra output dirs before commit).

## Starting points for next session
- Inspect `git log -n 2`, read Milestone 7 doc if present, build on current HEAD. Keep `.harness/` untouched; no runtime deps added in M6.
