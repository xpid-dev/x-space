# RFC Review — Milestone 4 (Persistence, Polish & Audio)

The RFC is well-grounded: envelope design, seam handling, ratchet awareness, and
test-plan coverage are all consistent with the handoff and existing code. Concerns
below are concrete, not nitpicks.

## Blocking Concerns

1. **Save validation is too shallow for the "tampered ⇒ graceful reset" claim.**
   The RFC validates only version/BOARD_SIZE/phase/player count. A stale or
   tampered save can still hard-crash on resume: deck card ids not in the `CARDS`
   registry will break `drawCard` reshuffle/`applyCardEffect` and
   `describeEvent`; ownership keys/values, `players[].position` bounds,
   `blackHoleTurns`, `debt.creditorId`, and `prompt` payloads (spaceIndex/deck)
   are unvalidated. Validation must check deck ids against `CARDS`
   (`src/lib/engine/cards.ts`) and field-shape every persisted member, or the
   acceptance criterion "gracefully handle corrupt saves" fails on a whole class
   of corruption. Unit-test each rejection path.

2. **The simulation suite would test a copy of the game, not the game.**
   Turn orchestration (takeover → rent → card draw → buy/upgrade prompt) lives
   only inside `GameStore.roll()`/`continueCard()`/`#derivePrompt()`
   (`src/lib/stores/game.svelte.ts:301-380`, private). A bot in
   `src/lib/engine/simulation.test.ts` must re-implement that sequencing — a
   silent drift risk if store logic changes. Extract a reusable pure
   resolve-turn helper (engine or shared module) used by both store and sim, or
   drive the real store from the sim. Decide placement deliberately: engine
   purity is exempted for `*.test.*`, but importing `$lib/stores` from an
   engine-dir test is still a boundary smell — `check-arch-boundaries.mjs`
   intent matters here.

3. **Economy-tuning blast radius is unacknowledged.** "Tune curves or add
   escalation" touches `EARTH_GRANT`/`game.ts`, but existing tests assert these:
   `src/lib/engine/{game,cards,economy}.test.ts` and
   `tests/e2e/movement.spec.ts` reference Mission Grant/credits. The RFC must
   list which tests get updated and state that any escalation rule is
   deterministic under the seeded sim. Also decide *now* whether escalation is
   in scope — it's a spec-conditional branch, not a fallback to improvise
   mid-milestone.

4. **SFX wiring in the store will fire during vitest store tests.**
   `src/lib/stores/game.test.ts` and economy E2E run transitions in environments
   without `AudioContext`. Guard `play()` (no-op when context unavailable or
   muted) or inject a sink. Additionally, the engine emits **no** dice/step/warp
   events (handoff confirms; `roll()` diffs kept-cards manually) — the RFC must
   pin the exact observable store diff for each of the six SFX (e.g. step =
   view animation tick driven by `lastMove`, warp = `lastMove.warped`,
   blackhole = `inBlackHole` transition) so the builder doesn't invent event
   kinds or couple audio to logging.

## Advisory Notes

- `game.svelte.ts` is 711 lines vs the 776 max-file-loc ratchet — keep save/
  resume/SFX wiring thin and delegate fully to `persistence.ts`/`sfx.ts`.
- `handoff` nonce and `animations` are not persisted: re-bump the handoff on
  `resume()` so the resumed player gets the hotseat banner cue.
- Tiles are currently non-interactive spans (no button/role in `Tile.svelte`) —
  the inspector trigger needs keyboard/focus support, and must not fire during
  exiting dialogs (`data-state` contention) or ship animations.
- Mute E2E "gates AudioContext creation": stub `window.AudioContext` via
  `addInitScript` and count constructions; also verify the suspend→resume path
  after first gesture.
- Trim restored `log` to `LOG_LIMIT` for consistency; `Start New Game` should
  `discardSave()` before `start()` so no window exists where a stale save
  survives a fresh match.
- 100 seeded matches inside vitest: keep the per-match turn ceiling generous but
  bounded, and measure runtime (determinism gate forbids wall-clock timers, not
  slow suites).