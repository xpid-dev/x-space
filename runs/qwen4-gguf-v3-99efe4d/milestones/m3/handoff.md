# M3 Handoff — Space Monopoly

## Architecture
- `src/lib/engine/cards.ts` — pure deck logic: `freshDecks`, `drawCard` (pop → reshuffle discard → apply → log), `consumeEscapeThruster`, `hasEscapeThrusters`. 14 Cosmic Anomaly + 14 Subspace cards; keepables leave both piles until burned, then land in the Subspace discard. Import direction: `game.ts → cards.ts → economy.ts`; **economy.ts must never import game.ts** (cycle). `board.ts` stays frozen.
- `src/lib/engine/types.ts` — `CardEffect` union (`credits` | `payPerUpgrade` | `moveTo` | `gainKeepable`), `RollOutcome` (settled facts on `GameState.lastRoll`: dice/landed/warpedTo/grant/trapped/drawn/cardJump), `SpeedModifiers`, `GameConfig`.
- `src/lib/stores/game.svelte.ts` — dialog precedence **victory > card > liquidation > buy/upgrade/takeover**; `settleLanding()` runs after `dismissCard()` at the FINAL position so card moves settle like dice landings (no chain-draws, no re-warp, no Earth grant). Rent messages come from the log line, not roll copy.
- View: `CardDialog`/`TakeoverDialog`/`HelpDialog` built directly on bits-ui primitives (shadcn wrapper would double the backdrop); `TurnBanner` keyed on handoff id; `src/m3.css` holds all M3 styles (**app.css is frozen at 815 lines — never grow it**).

## Invariants & gotchas
- Tailwind v4: `-translate-x-1/2` compiles to native `translate` which **composes** with `transform`; keyframes must animate deltas only.
- Column flex + `flex: 1` collapses children to text height (the `.setup-help` bug); use `align-self: stretch`.
- Card-trap (`moveTo` + `trap`) must set `lastRoll.trapped` too — the view styles tokens from the roll outcome.
- Coarse-pointer floor: ≥44px targets (icon row is a 6-col grid with the seat badge hidden on touch).

## Verification seams
- `window.__spaceMonopoly`: `setDice/setState/setCredits/setPosition/setDeck/setHeldCards/setTrapped/setOwner/getDialog`.
- E2E `startMatch()` stages benign decks (`eclipse`/`relayBonus`) so M1/M2 rolls onto card spaces stay deterministic; `endTurn()` drains card/takeover dialogs in a loop.
- Gates: 142 unit tests (5 files), 62 E2E (2 viewports), `npm run verify` bare. Ratchets: ts-escapes 0, rot-markers 0, max-file-loc 815, lint-warnings 0.

## Next session (M4 — docs/5-milestone-polish.md)
- Read `docs/5-milestone-polish.md` + this file + `git log` first. Board/HUD/dialog motion is already in place; polish per brief, keep engine pure, extend `m3.css`-style per-milestone CSS files.