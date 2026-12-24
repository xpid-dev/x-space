# Handoff — Milestone 3 (Space Twists, Cards & Speed Modes) — remediation R1

## Architecture
- `engine/` pure TS: `types.ts` (ShipConfig/DEFAULT_SHIPS, CardId/DeckState, Modifiers, TURN_LIMIT_ROUNDS=20); `cards.ts` (13+13 cards, Fisher–Yates, drawCard w/ reshuffle + keep-cards leaving the cycle); `game.ts` (createGame/Quick Start, moveShip thruster auto-burn, endTurn→TransitionResult w/ round-limit victory, applyCardEffect, takeover, bankruptcy); `economy.ts` +netWorth. Events never on GameState.
- `stores/game.svelte.ts`: start(count,opts) caches `#lastOptions`; **rematch() replays them** (REV-1 fix); roll() derives takeover→rent→card-draw→landing prompts; continueCard/acceptTakeover/declineTakeover; handoff.nonce bumps on player change. Seams: `?dice=`, `?cards=` (ids, own stream), `?setup=`.
- `components/`: setup/SetupScreen, help/HelpScreen, hud/{CardDialog,TakeoverDialog,TurnBanner,VictoryModal} on ActionDialog; board/palette.ts. `economy.css` holds M3 styles; **app.css at ratchet ceiling — new styles go in economy.css**.

## Invariants & gotchas
- **Rematch contract (REV-1):** rematch() must replay the last StartOptions (names/ships/modifiers) — never reset to defaults. Guarded by `src/lib/stores/game.test.ts` (vitest can import the .svelte.ts store directly) + economy.spec "REV-1" test; defects.json entry `rematch-drops-start-options`.
- **bits-ui Switch drops `data-testid`** — hook on wrapper span; assert inner `[role=switch]` `data-state`.
- **draw vs effect**: drawCard settles piles at prompt time; applyCardEffect runs on Continue, then landing prompts re-derive. **Takeover checked BEFORE rent** (accept skips rent; decline falls through).
- Escape Thrusters leave the deck cycle at draw; auto-burn on Black Hole entry via moveShip.
- Tile typography container-driven (`@container`, never viewport MQ); dice padding absolute clamp. Match only `[data-state="open"]` dialogs (exit contention).
- `vite preview` serves stale assets after rebuild — restart per build; never leave background servers.

## Tests
- Unit `npx vitest run` (116, incl. store tests). E2E `npx playwright test` (74, desktop+mobile); `tests/e2e/helpers.ts` endTurn() matches only open dialogs. defects.json = 4 permanent checks. `npm run verify` bare before commit; `npm run screenshot` → `.impeccable/review/`.

## Next session
- QA minors (unfixed, non-blocking): setup swatches(22px)/icons(32px)/switch(20px) < 44px touch floor; Mortgage button 34px; dialogs have no scrim; wormhole subtitles show raw ring indices; ~10px upgrade icons; UI uses ¢ while docs say "CR"; setup swatch/icon orphan-row wrap (6+2 / 4+2).
- M4 localStorage: keep events off GameState (TransitionResult only) so nothing stale persists.
