# RFC Review — Milestone 3

Overall the RFC is well-grounded: engine purity, seam strategy, defect #3 dialog-exit
handling, app.css ratchet ceiling, and the verify plan are all sound. Concerns below are
gaps to resolve before or during implementation.

## Blocking Concerns

1. **Card draw vs. effect-application timing is contradictory.** The RFC says
   `drawCard(state, rng)` "applies effects" and is pure, but also that the dialog
   "Continue applies the drawn effect (draw happens at prompt time so the dialog is the
   reveal)." Both cannot be true: if effects apply at roll time, tokens/state mutate
   before the player sees the card. Split into `drawCard` (pop/reshuffle, return card)
   and a separate `applyCardEffect(state, cardId)` invoked on Continue, and specify that
   the store calls draw at prompt time and apply on Continue.

2. **Post-card-effect prompts are unaddressed.** Hyperjump moves the player to index 27
   (The Moon, a property) — does a `buy` prompt derive afterward? Gravity Surge lands on
   the Black Hole (trap or thruster exit, then what?). `roll()` must re-derive the prompt
   after `applyCardEffect`, and the RFC should state which landing effects (rent, buy,
   upgrade, trap) resolve post-card-move; otherwise cards can strand the player mid-turn.

3. **Hostile Takeover ordering vs. automatic rent is ambiguous.** `roll()` already calls
   `applyRent` before `#derivePrompt`, so "fall through to normal rent/debt path" when
   takeover is unaffordable is unreachable as written — rent has already been charged and
   affordability is judged on post-rent credits. Decide explicitly: evaluate takeover
   *before* rent (suppress rent while the decision is pending) or define it as an optional
   purchase after rent, and document the order in Help copy.

4. **Escape Thruster deck accounting is unspecified.** "Kept cards are never re-drawn"
   requires removing the thruster from the deck cycle when drawn — otherwise the next
   reshuffle re-introduces it and the "all 12 cards seen before repeat" test becomes
   ill-defined. State where `kept` cards live: removed from `drawPile`/`discardPile` at
   draw time, returned only at match end.

5. **RNG stream composition across seams.** Quick Start ("one shuffled rng pass"), dice
   (`?dice=`), and cards (`?cards=`) must not share one rng stream, or forcing dice in E2E
   will silently perturb card draws and Quick Start deals. Give each its own injected
   generator. Also prefer `?cards=` taking card **ids** rather than floats — the
   float→card inverse mapping after a shuffle is fragile and hard to author.

6. **`endTurn` signature change and the bankrupt path.** Round-limit victory means
   `endTurn` must return a `TransitionResult` (events for `round-limit`/`victory`),
   changing both store callers. Note `bankrupt()` bypasses `advance()` and calls `endTurn`
   directly — the handoff `handoffNonce` bump and victory check must happen there too, or
   the banner silently skips turns after a bankruptcy. Define the wrap predicate precisely
   (e.g. `next <= current`); skipped bankrupt players make "wraps to first solvent player"
   ambiguous.

## Advisory Notes

- **`Player.ship` in engine types:** ship `icon` is a view concern (lucide name). Keep a
  stable ship id/color in engine state and map to icons in the view layer; don't import
  `board/palette.ts` into the engine (boundary gate forbids components→engine imports).
- **`netWorth()` formula:** spec says "credits + property value." Decide whether mortgaged
  properties and galaxies count, reuse `economy.ts` helpers (`mortgageValue`,
  `upgradeSellValue`, `liquidationValue`) rather than re-deriving, and put the tie-break
  (lowest player id) in Help copy.
- **Solar Flare semantics:** confirm Starbase counts as 4 tiers via `upgradeTierCount`,
  and make Help copy match exactly.
- **Store size:** `game.svelte.ts` is already 460 lines; card/takeover/help wiring could
  push it toward the 776-line ratchet ceiling. Keep seam plumbing lean or extract prompt
  derivation into a helper module.
- **Existing E2E selectors:** rewriting `SetupScreen.svelte` risks breaking start-flow
  selectors in `smoke`/`movement`/`economy` specs — re-run those early, not just at the
  final gate.
- **Handoff banner suppression:** RFC lists victory/debt dialogs; also suppress (or queue)
  while the card dialog is open so the banner doesn't compete with the card reveal.