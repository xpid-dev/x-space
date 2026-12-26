# RFC Review — Milestone 1 (Skeleton, Board & Movement POC)

Overall: the design is sound — engine/view split, deterministic seams, seeded E2E, and reduced-motion handling are all the right shape. Notable gaps below must be answered by the Builder before/during implementation.

## Blocking Concerns

- **Unaffordable auto-pay on the 3rd trapped turn is undefined** (`.harness/rfc.md` L34/L56, spec §4). RFC: auto-pay 150 "if affordable" → but if the player can't afford it, what happens? The fuel button is hidden when unaffordable (L54) and non-doubles keep `blackHoleTurns++` — the player can never escape (soft deadlock), and the E2E expectation ("trapped doubles escape or auto-pay per seed", L65) is untestable. Builder must specify the behavior (stay trapped with `blackHoleTurns` continuing, or free regardless) and unit-test it (`game.test.ts` L64).

- **Default RNG source is undefined while `Math.random` is banned** (L36/L50). "default `randomRng`" has no defined source. With `Math.random` forbidden in engine *and* store, the smoke path (`/` with no `?seed=`) is undefined — `randomRng` must come from a documented non-Math.random source (e.g. `crypto.getRandomValues`). Also pin how `?seed=` flows: `?seed=<int>` is stored in the store and `createRng(seed)` is built once per game; `createGame(playerCount, { seed? })` (L26) is otherwise a dead parameter — clarify the seed is store-only, not engine state.

- **Grid index→cell mapping is unpinned** (L44 vs docs/1-overview.md §2, docs/2-milestone-poc.md §2). Spec: Earth=0 bottom-right, Wormhole Alpha=7 bottom-left, Black Hole=14 top-left, Wormhole Beta=21 top-right. RFC's "corners at (0,0)/(0,7)/(7,0)/(7,7)" gives only the corner *set*, never which index lands in which cell. This is the one place a wrong guess passes unit tests (geometry-agnostic engine) and the E2E's `data-space` assertions (engine-state, not physical position) — only a visual check catches it. Make the explicit `index → (row, col)` map part of the plan (and assert it in the E2E or a view test).

- **Animation vs. gameplay-lock contradiction** (L48). "Roll button disabled during animation" + "never block gameplay on motion" conflict when the path is a 14-space warp: `steps[]` = one keyframe per cell, so Roll is locked for the whole half-board travel. Fix before implementation: cap per-step duration, shorten warp animations (jump/arc to destination), and/or allow End Turn during animation while keeping Roll/Dice disabled. The `data-settled` seam (L48) stays valid either way.

## Advisory Notes

- Move/wrap semantics are underspecified in one corner case: a trap-escape doubles move from 14 (roll ≤ 12) can land on a property/galaxy but never Earth/wormhole — fine, but document "doubles escape resets `blackHoleTurns=0` and `inBlackHole=false`" explicitly (L34).
- E2E oracle is self-referential by design (app + test import the same engine, L36/L57). Keep unit suite as the rule-truth source; state in the RFC that the E2E verifies wiring/non-regression, and don't let E2E expectations silently override failing unit assertions.
- `log: string[]` is unbounded (L23) — cap it in the engine (e.g. keep last N moves) so long hotseat games don't grow memory; it's pure state, cheap to bound now.
- Token positioning via ResizeObserver + DOM rects (L44) is workable but heavy and racy on resize; a fractional-grid-fraction stylesheet (`position:absolute` from cell indices) is simpler, resize-proof, and reads naturally for the WAAPI keyframes. Consider it.
- "no escape button shown when untrapped" (L54) — also hide/disable the fuel button when unaffordable (not just when untrapped).
- Deploy workflow: hardcoding `BASE_PATH=/x-space` (L46) is fine given the repo, but note it breaks silently on rename; consider deriving from `github.event.repository.name` with the same fallback. Add `environment: github-pages` if Pages requires it — minor.
- `.harness/rfc.md` L57's "never re-derived inside the test" reads ambiguously against L36's "E2E derives expected outcomes by re-importing the engine with the same seed" — the intended oracle is: seed hardcoded in the spec file, expected positions replayed from the engine, *not* DOM dice. Say so plainly.
- Smoke spec (`tests/e2e/smoke.spec.ts`) will pass unmodified but assert nothing about Setup-first — consider adding one web-first "Setup is the first screen" assertion to the new E2E rather than to smoke (keeps smoke unmodified as specified).
- `strict` TS + Biome + ratchet (max 450 lines/file, zero `any` in non-UI `src/`) — `game.ts` should stay modular (types/rng/board/game/log) if it creeps past 350 lines.
