# RFC Review — Milestone 4 (Persistence, Polish & Audio)

Overall the RFC is well-scoped and layer-correct (persistence/audio outside the engine, SSR guard, ratchets acknowledged). Three blocking gaps below.

## Blocking Concerns

1. **The sim will NOT be deterministic as planned.** The RFC's "no `Math.random` in tests" claim fails: `rollDiceAndMove` calls `drawCard(next, space.deck)` with no rng (`src/lib/engine/game.ts:375`), and `drawCard` reshuffles via `shuffle(discardPile, rng)` defaulting to `Math.random` (`src/lib/engine/cards.ts:389,400`). Injected dice + `createGame(rng)` only pins the initial shuffle; every discard reshuffle is nondeterministic. Additive fix required: thread an optional `rng` through `rollDiceAndMove` → `drawCard` (default `Math.random` keeps all 142 existing tests green).

2. **`resumePhase` must be persisted, not hardcoded.** `payFuel` sets `resumePhase = phase`, which can be `"awaitingRoll"` when a trapped player pays fuel outside a landing (`game.svelte.ts`, `payFuel`). The envelope's "reset resumePhase to `awaitingEndTurn`" breaks the acceptance criterion "restores the exact game state" on that path — after settling the debt the player would get End Turn instead of Roll. Persist `resumePhase` in the save envelope.

3. **Simulation risks duplicating the store's settlement sequence.** The view store encodes non-trivial ordering: card presented before settlement, `settleLanding` precedence (liquidation → rent → decision), and `endTurn` throws once a winner exists (`game.ts:260`). A headless `simulation.ts` that re-implements this can silently diverge from what players actually experience. Either extract the pure settle sequence into the engine and have both store and sim call it, or have the sim mirror the exact call order with an explicit assertion that sim outcomes match store-driven outcomes on a seeded replay.

## Advisory Notes

- **Validate saves concretely.** "Structural validation" should check: players length 2–4, `currentPlayerIndex` in range, `owners` keys < `BOARD.length`, `pendingDecision.kind` known. A partially-written but valid-JSON save (quota edge) would otherwise crash the board with out-of-range access.
- **LOC headroom:** `game.svelte.ts` is 603 of the 815 max-file-loc ratchet. Prefer one centralized persist trigger (observe `game`/`phase`/`pendingCard` changes) over per-action hooks, and keep resume/inspector wiring thin.
- **Vitest ceiling:** `testTimeout: 5000` (`vite.config.ts`). Split the 50+ match suite into parameterized per-seed tests — better diagnostics and avoids a single-test timeout blowup.
- **Turn budget is loose:** ~600 turns vs. the spec's 10–20 min target (the existing 20-round Turn Limit ≈ 40–80 turns). Report median/max and consider a tighter assertion (~150) so stalls surface early instead of passing under a generous cap.
- **"Start New Game" must overwrite** the existing save key, and the resume prompt must not auto-restore before the user chooses.
- **Audio testability:** Vitest runs in a node environment (no `AudioContext`). Keep `playSfx` stubbable/injectable for unit tests or rely on the E2E mute-toggle coverage; also no-op safely when context creation is blocked in headless Chromium.
- **Step SFX hooks** into movement-animation legs live in `Board.svelte`, not the store — ensure the seam's "snap, no flight" path doesn't double-fire or drop step sounds.
- `x-space.save.v1` key plus envelope `v` is redundant but harmless; keep whichever, just don't let them disagree.