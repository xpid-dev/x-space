# Handoff — Milestone 1 (Skeleton, Board & Movement POC)

## Architecture map
- `src/lib/engine/` — pure TS, zero Svelte/DOM: `types.ts` (BOARD_SIZE 28, corners 0/7/14/21, EARTH_GRANT 200, FUEL_COST 50, BLACK_HOLE_MAX_TURNS 3, STARTING_CREDITS 1500), `board.ts` (28-space ring), `game.ts` (`createGame`/`rollDiceAndMove`/`payFuel`/`endTurn`, immutable, `rng` = only nondeterminism seam).
- `src/lib/stores/game.svelte.ts` — runes store `game.state/lastMove/log/animations` + `roll/burnFuel/advance/quit`; `?dice=d1,d2,…` forces faces (2 per roll).
- `src/lib/components/board/` — `layout.ts` (ring idx→8×8 cell), `palette.ts`, `Board/Tile/Token.svelte` (WAAPI FLIP glide; reduced-motion guarded). `hud/` (`Hud.svelte`, `Die.svelte` CSS pips). `setup/SetupScreen.svelte`; `routes/+page.svelte` swaps setup↔board; `app.css` theme.

## Invariants & gotchas
- Ring idx 0–27 clockwise; warp never re-checked (7→21 no grant; 21→7 +200); pass/land 0 = one +200; trapped: non-doubles waits 1–2, turn 3 auto-pay+fueled move, doubles escape+move, manual `payFuel` frees in place. No `phase` field.
- **Dice padding must be absolute** (`clamp(5px,1.1vmin,9px)`), never `%` — global border-box makes % padding resolve against the wide HUD, inflating `.die` and collapsing pips (QA-1).
- **Mobile tile labels: letter-spacing 0 + weight 700** (≤480px) — letter-spaced ~7px uppercase garbles at DPR1 (QA-2). Keep `.tile-name{min-width:0}`; headless Chromium doesn't hyphenate.
- Never name a component local `state` (collides with `$state`). Svelte 5.45 lacks `#snippet`-in-script/`#const`.
- Animation is cosmetic; engine settles synchronously. `matchMedia`/WAAPI only in `onMount`/`$effect` (prerender-safe).

## Test / verification seams
- Unit: `npx vitest run` (36). E2E: `npx playwright test` (20) — `movement.spec.ts` (dice seam, settled `data-*`), `smoke.spec.ts`, **`legibility.spec.ts`** (QA-1 dice size/pip area; QA-2 no mid-word breaks/clipping/≥7px/mobile ls=0).
- `defects.json` guards both bug classes. `npm run verify` bare before commit; board captures via `npm run screenshot`.

## Starting points for next session
- M2 economy: Buy/Pass dialog on unowned `PropertySpace`; rent tiers/prices in board data. Extend `GameState`/store for cards & speed modes (M3); dice seam in `GameStore#diceRng`.