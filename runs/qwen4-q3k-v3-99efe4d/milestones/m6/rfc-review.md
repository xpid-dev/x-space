# RFC Review — Milestone 6 (AI Opponents & Save Migration)

Overall the RFC is well-grounded: it respects prior-milestone contracts (REV-1 rematch
cache, graphics-key-beside-save pattern, help-drift derivation, dialog-exit matching),
keeps `ai.ts` pure with injected RNG, and schedules the right defect-class guards.
Four blocking issues must be resolved before/during implementation.

## Blocking Concerns

1. **`!aiBusy` on `canRoll`/`canEnd` breaks the controller's own dispatch.**
   `GameStore.roll()` and the end-turn path early-return on `this.canRoll`/`this.canEnd`
   (`src/lib/stores/game.svelte.ts:196–215`, `roll()` ~line 328). If those getters gain an
   `!aiBusy` guard, `chooseAiAction` → `game.roll()` becomes a silent no-op. The RFC's
   "store methods … callable by the controller only via its dispatch" names no mechanism.
   Decide explicitly: either lock controls at the **view layer only** (HUD/dialog buttons
   disabled via `aiBusy`, engine-method guards untouched) or give the controller a documented
   internal dispatch path that bypasses the human guard. Pin with a Vitest test (AI dispatch
   succeeds while `aiBusy` is true).

2. **Landing-prompt dialogs are unguarded during AI turns.** In mixed Human/AI matches an
   AI's `buy`/`upgrade`/`takeover` prompt opens the same dialog a human would click
   (`game.svelte.ts` prompt state + prompt dialog components). Disabling HUD inputs does not
   cover this — a human click could resolve the AI's decision mid-pacing, violating
   "human clicks cannot corrupt the active turn state" (spec §3). The RFC must state how
   prompt dialogs render/dismiss for AI seats (e.g. non-interactive summary + auto-resolve)
   and add an E2E guard.

3. **No `victory()` seam exists to invalidate the generation token.** Grep of
   `game.svelte.ts` shows phase transitions happen inside `#endTurn`/`roll` — there is no
   `victory` method to hook. Enumerate the real seams: `start`, `quit`, `resume`, `loadSaved`,
   plus derivation of `aiActive` from `state.phase === "playing"` (victory/quit already null
   the state). Also `resume()` sets `savedMatch = null` — confirm the token bumps there too.

4. **v2 `startOptions` validation must cross-check against `playerCount`.** Current
   `validStartOptions(value)` (persistence.ts:194) takes no count. A tampered/corrupt v2 save
   with `controllers.length !== playerCount` or bad enum values would pass validation, then
   `controllers[seat]` reads `undefined` → seat silently misbehaves. Add length/enum checks
   (requires threading `playerCount` into `validStartOptions`) and a corrupt-fixture test.

## Advisory Notes

- **Corrupt v1 cleanup:** on `migrateSaveV1` returning null (corrupt legacy payload), also
  `removeItem(legacy key)` — otherwise it re-fails on every load. Also remove a stale v1 key
  when a valid v2 save loads (both keys should never coexist).
- **`$effect` pacing hygiene:** guard scheduling with the single pending handle *and* an
  in-flight `aiBusy` flag so re-runs triggered by every reactive read (log, lastMove nonce,
  animations) can't double-schedule; wrap condition reads in `untrack` where appropriate.
- **Simulation DRY:** reuse the existing simulation.test.ts bot policy for the "Human" side
  of Human-vs-AI sims instead of a second policy; the All-AI sims can then be pure
  `chooseAiAction`-driven with the same MAX_ROLLS stall ceiling.
- **Purity enforcement:** no boundary-check script exists today despite the spec citing one;
  a cheap Vitest test asserting `ai.ts`'s import graph stays inside `src/lib/engine/` would
  honor "enforced by architectural boundary checks" at ~10 LOC.
- **Black Hole fallback:** pin the case where a trapped AI has < FUEL_COST and no thrusters —
  the decision must be `roll` (auto-pay at turn 3 is engine-owned), never `fuel`.
- `SetupScreen.svelte` (231 LOC) and `Hud.svelte` (176 LOC) have ample room under the 776
  ceiling; the fresh-stylesheet fallback is reasonable but likely unnecessary for the
  per-seat toggle — try existing sheets first.