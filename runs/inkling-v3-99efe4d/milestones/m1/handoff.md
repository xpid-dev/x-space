# Milestone 1 handoff — Skeleton, Board & Movement POC (post-remediation round 2)

## Architecture map
- `src/lib/engine/` — pure TS, zero Svelte/DOM. `types.ts` (Space/Player/GameState/MoveRecord), `board.ts` (28-space ring, corner indices), `rng.ts` (`createRng`=mulberry32, `randomRng`=crypto.getRandomValues; no Math.random), `game.ts` (`createGame`, `rollDiceAndMove`, `payBlackHoleFuel`, `endTurn`; immutable).
- `src/lib/stores/game.svelte.ts` — Svelte-5 rune class `gameStore`; rng instance held per game (store-only `seed` seam, never in engine state).
- `src/lib/components/board/geometry.ts` — pinned index→(row,col) map (8×8 reference ring, Earth=0 at (7,7)); `spaceCenter`/`tokenCell`/`PLAYER_COLORS`.
- `src/lib/components/board/` — `board.svelte` (grid + WAAPI mover), `space-tile.svelte` (in-flow name/tag/hint; per-name tier from longest word), `center-hud.svelte` (shadcn Card/Button/Badge), `dice-die.svelte`, `geometry.test.ts`, `center-hud.architecture.test.ts`, `mobile-tiles.architecture.test.ts`.
- `src/lib/components/setup-screen.svelte` — first screen; player-count picker + start.
- `src/routes/+page.svelte` — setup→board shell; header New-game `Button`; reads `?seed=` at mount.
- `src/app.css` — tokens, starfield, board/HUD/tile styles; mobile ≤560px block (see invariants).
- Tests: `tests/e2e/movement.spec.ts` (both viewports), `tests/e2e/board-tiles.spec.ts` (mobile tile-legibility floor), `tests/e2e/smoke.spec.ts`; `defects.json` carries the two permanent regression checks (both unchanged).

## Invariants & gotchas
- Seeded games: `?seed=<int>` → store.rng = mulberry32(seed) built once per game. Engine never reads the seed.
- Trap only on *landing* (path through 14 does not trap). Warps only on *landing* on 7/21. Earth payout +200 = any touch of cell 0, once per move (incl. 21→7 warp crossing).
- Black Hole: trap sets `BlackHoleTurns=0`; doubles frees + moves from 14; 3rd trapped roll auto-pays 150 fuel if affordable; fuel escape is free-button with no move.
- Wormhole warp path ends with the destination cell; animation renders walk + fade-pulse jump instead of a fake 14-step path.
- Token hidden while mover animates; `data-settled` flips false→true; Roll disabled until settled, End Turn always enabled.
- Mobile (≤560px) legibility floor (enforced in both architecture tests): ~47×96px portrait cells; names un-rotated ≥8px (lg ≤7ch 0.55rem/-0.03em, md/sm 8px/-0.12em ≤10ch, micro 8px/-0.05em ≥11ch) — word-boundary wrap, `overflow-wrap:anywhere` only for the 12ch Transmission words; tags/hints ≥0.48rem, index ≥0.48rem, tokens 0.62rem chips (2×2 grid, bottom-anchored with 1.5rem tag reservation); header New-game ≥44px. No rotate()/vertical writing/nowrap-clipping.
- HUD: Card supplies the panel, CardContent the layout; `.hud-action-btn` family ≥44px targets; trapped chip is a shadcn Badge.
- Biome double-quotes/tabs; run `npm run format` after editing. Engine purity gate bans DOM/Svelte/$lib in `src/lib/engine/`.

## Test / verification seams
- Unit: `npx vitest run` (scripted RNG, no real randomness).
- E2E: `npm run test:e2e` — both viewport projects; assert data-space/data-settled + credits, never DOM dice. Board-tiles spec asserts ≥8px / no spill / labels visible at 390×844.
- Screenshots: `npm run build && npm run screenshot -- --click "[data-testid=start-button]" --wait-for "[data-testid=board]"` (default captures Setup).
- Full gate: `npm run verify` bare (never piped).

## Starting points for next session (M2 — Core Economy & Upgrades)
- Engine: `game.test.ts` is the rule-truth doc — add buying/rent/upgrade transitions mirroring the scripted-RNG pattern; `BOARD.rentTiers`/`basePrice` in board.ts are seeded but unused.
- View: `space-tile.svelte` renders `tile-index`, group bars, glyph, name, tag, hint; ownership/outpost markers aren't wired yet (no ownership state in engine).
- E2E seams: reuse `?seed=` replay pattern; extend movement.spec rather than adding parallel tests.
- Consider: M3 names/colors/modifiers extend setup-screen; seed badge/brand-sub stay hidden ≤560px by design.
