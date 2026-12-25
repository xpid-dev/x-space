# Milestone 1 Handoff — Skeleton, Board & Movement POC

## Architecture map
- `src/lib/engine/`: pure TS (no Svelte/DOM). `types.ts` defines the 28-space `Space` union, `Player`, `MoveResult`, `GameState`; `board.ts` owns the clockwise board data/lookup; `game.ts` owns pure immutable actions (`createGame`, `rollDiceAndMove`, `resolveBlackHole`, `endTurn`).
- `src/lib/stores/game.svelte.ts`: `GameStore` bridges engine state to UI (`screen`, `state` via `$state.raw`, dice queue, `moveId`, event log). `src/lib/test-hook.ts` installs `window.__xSpaceTest`.
- `src/lib/components/board/`: `layout.ts` maps ring indices to the 8×8 perimeter; `Board.svelte` + `SpaceTile.svelte` + `TokenLayer.svelte` render the ring, 2×2 token slots, and WAAPI ship paths.
- `src/lib/components/hud/`: `SetupScreen.svelte` (Setup-first, 2–4 players), `GameHud.svelte` (roll/end turn/Black Hole choices), `DiceDisplay.svelte`; `src/lib/styles/setup.css` owns Setup styling.
- `src/lib/theme/colors.ts`, `src/routes/+page.svelte`; static deploy via `scripts/write-version.mjs`, `static/.nojekyll`, `.github/workflows/deploy.yml`.

## Invariants & gotchas
- Engine settles synchronously; `MoveResult.to` is post-warp position, `steps` excludes `from`/includes raw landing. Warp only on landing, never chains; Wormhole Beta grants +200 on arrival; landing Black Hole traps but still ends the turn.
- Black Hole: non-double trapped turns 1–2 → `black-hole-choice` with `pendingRoll` and `lastMove=null`; `stay` produces no movement; 3rd trapped attempt auto-pays 50 fuel; paid/auto escape emits `MoveResult` from 14 with landing effects.
- UI animation is latest-move-wins (`moveId`); tokens expose settled `data-space`, `data-player-id`, `data-moving`; `prefers-reduced-motion` bypasses WAAPI. View-layer geometry only — ring order 0–27 is invariant.
- Tile layout: portrait tiles stack head/name/2×2 grid; desktop (≥1024px) uses a 2-col grid (head spans; label col 1, token-grid col 2). `--token-size` is capped by `min(2.1vw, 2.9vh)` so wide desktop rows never squeeze the label; keep label and token-grid rects disjoint (regression test covers all 28 tiles + double occupancy on space 11).
- Setup roster: 2-col grid for 2 and 4 commanders, 3-col for 3; name uses `whitespace-nowrap` with no truncation/ellipsis — keep `Commander 1..4` fully inside cards at all viewports.
- Board labels use soft hyphens for long words; keep word-boundary/soft-hyphen wrapping (no wbr/balance). Mobile 390×844 is the tight layout floor (labels ≥8.5px, touch ≥44px, no overflow).
- Pure engine tests deterministic; e2e drives dice via `window.__xSpaceTest.forceDice` and asserts settled `data-space`, never blind sleeps.

## Test seams & gates
- Unit: `src/lib/engine/*.test.ts`, `src/lib/components/board/layout.test.ts` (43 tests). E2E: `tests/e2e/{smoke,movement,layout}.spec.ts` × 3 Playwright projects (`chromium`, `tablet-chromium`, `mobile-chromium`) = 33 tests. `layout.spec.ts` now includes permanent regressions for Setup roster truncation and label/token-grid overlap.
- `defects.json` registers both regression checks (`npm run build && npx playwright test tests/e2e/layout.spec.ts -g ...`); do not remove/alter their check commands (defect ratchet).
- Helpers in `tests/e2e/helpers.ts` (`startGame`, `queueDice`, `rollTo`, `endTurnTo`, `routeP1ToBlackHole`). Key selectors: `[data-screen]`, `[data-testid=...]`, `[data-board]`, `[data-tile-index]`, `.ship-token`.
- Final gate: `npm run verify` bare (check → lint → test → build → e2e → screenshot); inspect `.impeccable/review/{desktop,tablet,mobile}.png` against `docs/DESIGN-BRIEF.md`.

## Next-session starting points (Milestone 2 — Economy)
- Extend `Space`/`Player`/`GameState` for ownership, purchases, rent, and upgrade levels in `types.ts` / `board.ts` / `game.ts`, keeping pure immutable transitions and explicit phase contracts.
- Add phase/actions UI in HUD/dialogs (reuse shadcn-svelte dialog/card/button), wiring through `GameStore`; persist match state if specified.
- Preserve test-hook dice seam and settled-position assertions; add engine tests for each economy branch before UI wiring, then extend `movement.spec.ts` or add `economy.spec.ts`.
