# RFC Review — Milestone 6 (AI Opponents & Save Migration)

Overall the RFC is well-scoped and boundary-aware. Four issues must be addressed.

## Blocking Concerns

1. **Stale v1 key resurrection (RFC "Persistence" section).** The RFC claims the
   legacy v1 key is "left until first autosave overwrites" it — false as written:
   `persistSave` writes to `SAVE_KEY` (persistence.ts:270), which becomes the v2
   key; the v1 key is *never* overwritten. Consequence: after migrating a v1 save,
   `clearSave()`/`discardResume()`/`resetToSetup()` (which delete one key,
   persistence.ts:290) leave the old v1 save behind, so a discarded/reset match
   **resurrects as a resume candidate on next boot**. `clearSave` must remove BOTH
   match keys, and boot must deterministically prefer v2 over v1. Fix the RFC text
   and add a unit test for "discard after migrate ⇒ no resume prompt".

2. **`aiActive` guard deadlocks the controller (RFC "Human lock" invariant).**
   The RFC says store actions "no-op for humans (guard by `aiActive` flag)" while
   the controller "drives the turn via store actions" — the same public methods
   (`roll`, `buy`, `pass`, `finishTurn`, `sellUpgradeAt`, `declareBankruptcy`).
   A blanket guard blocks the AI's own calls too. Decide now: guard at the
   UI/dispatch layer (disabled buttons + dialog-action gating) with store actions
   left as-is, or give the controller an explicit non-guarded entry point. Also
   state how dialogs (z-50, currently human-dismissable) become inert during AI
   turns without breaking the existing "dismiss via endTurn" M4 semantics.

3. **v1→v2 validation pipeline is underspecified (RFC "Migration" invariant).**
   `validateSave` rejects on `data.v !== SAVE_VERSION` (persistence.ts:196) and
   `isValidPlayer` is strict about shape. The builder needs: (a) validate against
   the **v1** player shape (no `controller`/`aiProfile`), migrate, then run the
   strict **v2** validator so migrated output provably passes; (b) the v2 validator
   must itself enum-check `controller`/`aiProfile` (invalid ⇒ decay, not accept);
   (c) preserve `savedAt` through migration so "saved … ago" stays honest. Also
   update every hardcoded `x-space.save.v1` reference the RFC's file list omits:
   `graphics.test.ts:100,228`, `tests/e2e/support.ts:144` (`waitForAutosave`),
   `tests/e2e/persistence.spec.ts:49,95`.

4. **AI decision context lives outside `GameState` (RFC "Key Types").**
   `chooseAiAction(state)` can see liquidation (`game.liquidation`) but NOT the
   buy/upgrade/takeover prompts — those are view-layer `pendingDecision`/
   `pendingCard`/`phase` in game.svelte.ts. Passing only `state` forces either a
   duplicated dialog-derivation in ai.ts (business-logic duplication) or a leaky
   store import (boundary violation). Define an explicit context/decision
   parameter (e.g. `chooseAiAction(state, { phase, pendingDecision, pendingCard })`)
   and map `AiAction` dispatch from the controller, keeping ai.ts pure.

## Advisory Notes

- **Resume must arm the controller:** if a resumed save's active seat is AI (or an
  All-AI v2 save), `resumeGame` needs to start the controller, not just stop it.
  Add to the teardown/resume invariant list.
- **Headroom:** game.svelte.ts is 750/815 lines. The startMatch wiring + guards
  plus `SetupPlayer` changes are tight; consider moving `rollCopy`/handoff helpers
  out if the ceiling bites rather than trimming tests.
- **Spec signature drift:** the milestone doc suggests `chooseAiAction(state, rng)`;
  dropping `rng` (decisions are deterministic, dice stay engine-side) is defensible
  — note the rationale in an ai.ts doc comment so the acceptance-criteria check
  ("injected deterministic RNG") reads as satisfied via `rollDiceAndMove`'s rng.
- **RM instant stepping** must still route through the real store actions
  (dialog/pendingDecision flow stays identical); ensure ≥1 observable beat so
  `waitForAiTurns()` polling has a stable marker (e.g. turnCount change) rather
  than racing 0ms scheduling.
- **Headless sims:** extend/reuse `simulation.ts`'s seeded-RNG harness
  (`createRng`, `rollDiceAndMove(state, undefined, rng)`) instead of a new loop;
  a headless "Human" seat is just a scripted policy — define it explicitly so
  Human-vs-AI balance tests are meaningful and deterministic.
- `SetupPlayer` additions should be optional inputs (defaulted in `createGame`) so
  existing `game.test.ts`/`simulation.test.ts` fixtures compile unchanged — the
  RFC implies this; make it explicit.