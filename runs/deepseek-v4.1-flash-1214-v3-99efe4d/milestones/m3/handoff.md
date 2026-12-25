# Milestone 3 Handoff — Cards, Speed Modifiers, Help & Hotseat Handoff

## Architecture map
- Card engine: `src/lib/engine/cards.ts` (14 cards/deck, seeded Fisher-Yates in `rng.ts`, non-repeating draw + discard reshuffle, `beginCardDraw`, `cardFeeAmount`, held `Escape Thrusters`) and `cardResolution.ts` (`resolveCard`: keep/discard, fees, Hyperjump, Gravity Surge trap, thruster storage, relocation landing economy, liquidation). `economy.ts` has `canOfferTakeover`/`resolveTakeover` pre-rent; `liquidation.ts` returns held thrusters on bankruptcy.
- Modifiers: `src/lib/engine/modifiers.ts` (`mergeModifiers` all false, `dealQuickStart` 2 free unowned planets/player, `TURN_LIMIT_ROUNDS = 20` wrap + `netWorth`/`turnLimitWinnerId`, takeover 2× base).
- Types (`types.ts`): `CardId`, `ShipColor`, `ShipIcon`, `PlayerSetup`, `GameModifiers`, `DeckState`, `PendingCard`, `VictoryReason = "elimination" | "turn-limit"`, phases `card-draw | takeover-decision`, events `card | card-kept | takeover | time-limit`; `GameState` adds `victoryReason`, `modifiers`, `round`, `decks`, `pendingCard`, `lastCard`; `Player` adds `color`, `icon`, `heldThrusters`. `setup.ts` owns palettes/icons/defaults.
- Store (`src/lib/stores/game.svelte.ts`): `startGame(count, { players, modifiers })`, `rematch()` reuses `lastConfig`, `openHelp/closeHelp`, `resolveCard`, `resolveTakeover`, `resolveChoice("thruster")`, `turnAnnouncement`/`dismissTurnAnnouncement`; `stores/log.ts` formats events.
- UI: `CardDialog`/`TakeoverDialog` via `ActionDialog`; `TurnBanner` announces commander/round, auto-dismisses, reduced-motion aware, and keeps a permanently mounted fixed-height `.turn-banner-slot` (idle transparent) so mount/exit never resizes the board; `HelpScreen` mounted globally in `+page.svelte` with nav (`#help-*`), scroll reset, engine-derived rules; `SetupScreen` has names, 4 colors/icons, 2–4 players, 3 default-off modifiers; `VictoryModal` shows net worth on `"turn-limit"`; `BoardScreen` header has Help/New Game; `GameHud` shows round/20, roster names, thruster choice, modifiers; `Board/TokenLayer/SpaceTile` render player colors/icons.

## Invariants & gotchas
- `VictoryReason` is `"turn-limit"` (not event `"time-limit"`); VictoryModal must check `"turn-limit"`.
- Card fee shortfall enters `liquidation` with full fee (`reason: "card"`, no creditor); never clamp credits. Thruster auto-spends before third-attempt 50 CR auto-fuel; kept thrusters move to discard on spend/bankruptcy.
- Hostile Takeover only on opponent-owned level-0 unmortgaged planet pre-rent when credits >= 2× base; decline/unaffordable re-resolves once with `skipTakeover: true`. Card-driven landings run same economy incl. takeover.
- Turn Limit ends only on a wrap at round >= 20; bankruptcy hand-off can trigger it. Quick Start uses injectable `rng`, never deals galaxies.
- `TurnBanner` uses `data-turn-player` (NOT `data-player-id`). Its slot is ALWAYS rendered (height 2rem / 2.15rem at ≥640px; idle transparent) — never conditionally mount it or board ResizeObserver fires and `TokenLayer.settleActive()` cancels ship animation. Help button only in header.
- Ratchet ceilings hold (`ts-escapes 0`, `rot-markers 0`, lint warnings 0, max LOC 448 = `SpaceTile.svelte`); don't grow near-ceiling files without splitting.

## Test seams & gates
- Unit: 8 files / 121 tests (`cards.test.ts`, `modifiers.test.ts`, prior).
- E2E: `milestone3.spec.ts` covers setup, Help, banner/reduced motion/no board resize (REV-2), cards, thruster, fee liquidation, Hyperjump, Turn Limit/rematch, Takeover. Helpers route dice to non-card spaces.
- `window.__xSpaceTest`: `forceDice`, `clearDice`, `loadState`; decks via `scenario({ decks })`. No waitForTimeout/sleep in specs.
- `defects.json`: QA-1, QA-2, REV-1, `REV-2-turn-banner-layout-shift` (`npm run build && npx playwright test tests/e2e/milestone3.spec.ts -g "turn handoff banner never resizes"`).
- Gates: `npm run verify` bare, ratchet/arch/determinism checks, inspect `.impeccable/review/{desktop,tablet,mobile}.png`.
