# RFC Review — Milestone 3 (Cards, Speed Modes, Setup, Help, Handoff)

Overall the RFC is well-grounded: it respects engine purity, the no-cycle convention
(economy.ts ↔ game.ts), the M2 "resolve once" invariant, and the test-seam pattern.
Card spaces confirmed at 4/18 (cosmicAnomaly) and 11/25 (subspaceTransmission); 14 cards
per deck is within the 12–16 spec range. Concerns below.

## Blocking Concerns

1. **Store `roll()` assumes post-roll state differs from pre-roll only by dice movement.**
   `src/lib/stores/game.svelte.ts` computes `landed = (from + total) % BOARD_SIZE`,
   `warped = after.position !== landed`, `grant = after.credits - player.credits`, and a
   pure dice `path`. With card draws inside `rollDiceAndMove`, Gravity Surge (trap at 14)
   renders as a "warp", Mining Dividend (+100) pollutes `grant`, and any card swing ≥200₡
   falsely triggers the "Mission Grant +200₡" branch of `rollCopy` (documented "kept stable
   for tests"). Restructure `roll()` so the movement event, grant copy, and
   `resolveLanding` derivation all key off post-card state, with card movement/grants tracked
   separately (or diffed against a pre-card snapshot).
2. **Card-draw ↔ liquidation ↔ dialog precedence is undefined.** A card payment (Solar Flare /
   Hull Repair while broke) can set `liquidation` mid-`rollDiceAndMove`, while `pendingCard`
   is also live. The store's `dialog` getter (winner > liquidation > buy/upgrade) must get an
   explicit card rung, and the flow (CardDialog dismiss → liquidation via existing
   `resumePhase` machinery) needs a defined order and one-shot consumption test.
3. **Hostile-takeover decline path is unspecified.** The RFC defines the `"takeover"` decision
   and `acceptTakeover` but never says what happens when the landing player declines: fall back
   to `payRent`, or nothing? The spec phrases takeover as optional ("lets you buy it"), so the
   decline behavior must be nailed down and tested. Also pin the branch to `kind === "property"`
   only — "un-upgraded planet" excludes galaxies; a 2×GALAXY_PRICE takeover would be invented
   rules the Help copy must then match.
4. **Import-cycle trap for Escape Thrusters.** Escape logic lives in `resolveTrappedTurn` /
   `payFuelAndRelease` in `game.ts`; discarding a used Escape Thruster needs `cards.ts`. If
   `cards.ts` imports `game.ts` (e.g. for `replacePlayer`) while `game.ts` imports `cards.ts`
   for the draw, the cycle the M2 header comment explicitly avoids reappears. Keep `cards.ts`
   importing only `board.ts`/`economy.ts`/`types.ts`; duplicate or relocate the tiny
   `replacePlayer` helper.

## Advisory Notes

- **Deck determinism mechanism waffles** ("`debugSetDecks` or seeded rng"). E2E must force a
  specific card draw; seeded rng only works if the store retains the seed across reshuffles.
  Pick one before building — a `debugSetDecks`-style seam is simpler and matches the existing
  `debugSetCredits`/`setPosition` pattern.
- **Chained draws:** a `moveBy(±n)` card landing on 4/11/18/25 silently skips a second draw
  (`resolveLanding` returns `"none"` for card spaces). Either guarantee no card targets a card
  space or document the no-chain rule (Help copy must match).
- **Turn Limit edge:** ensure the round-20 winner check never overwrites a winner already set
  by `checkVictory` (bankruptcy), and state precisely when "round 20" completes (wraparound in
  `endTurn`, which `declareBankruptcyAction` also calls — round counting stays consistent
  there, good).
- **Quick Start:** specify "unowned properties" excludes galaxies, and thread the injectable rng
  through `createGame(setup)` so deal order is testable deterministically.
- **Required `GameState` fields** (`decks`, `round`, `modifiers`) and `Player.heldCards` will
  break any test that constructs state literals; keep everything going through `createGame`.
- **File-size ratchet:** `game.svelte.ts` (~330 lines) plus card/takeover/help/banner logic
  risks the 450-line `max-file-loc` soft floor — consider extracting store slice or keeping
  dialog glue in components.
- Spec says "shadcn-svelte `Dialog`" for cards, but M2 established `ActionDialog` (direct
  bits-ui) as the motion language; reusing `ActionDialog` is the right call for consistency —
  just be deliberate about it.