# RFC — Milestone 1: Skeleton, Board & Movement POC

## Goal & Non-Goals
**Deliver:** deploy workflow, data-driven 28-space board + pure movement engine, Vitest suite, adaptive perimeter board UI (Setup-first, animated tokens, mobile-playable), Playwright E2E on built preview.
**Non-goals:** no economy/buying/rent, no persistence/localStorage, no cards, no Help screen, no audio, no AI. Engine stays pure TS (no Svelte/DOM imports ever).

## Key Types & Contracts (`src/lib/engine/types.ts`)
- `Space` discriminated union: `CornerSpace` (id 0/7/14/21), `PropertySpace` (colorGroup, price, rent), `GalaxySpace`, `CardSpace` (`"anomaly" | "transmission"`).
- `Player`: `{ id, name, position, credits, inBlackHole, blackHoleTurns }`.
- `GameState`: `{ players, currentPlayerIndex, dice: [d1, d2] | null, phase: "rolling" | "ended" }` — keep minimal; Milestone 3 extends.
- Determinism seam: `rollDiceAndMove(state, rng?: () => number)` — default `Math.random`; tests inject a seeded PRNG. Engine is synchronous and returns a new state (or mutates a draft — pick immutable-for-tests).
- Rules: `(pos + roll) % 28`; +200 on pass/land 0; land 7 → 21; land 21 → 7 **with +200** (warp passes Earth); land 14 → trap, `blackHoleTurns = 0`; trapped turn: doubles → escape + move (double roll advances), else fuel pay or auto-pay on turn 3.

## Files to Create / Modify
- `src/lib/engine/types.ts`, `src/lib/engine/board.ts` (28 spaces, corners at 0/7/14/21, geometry-agnostic — no grid coords), `src/lib/engine/game.ts` (`createGame`, `rollDiceAndMove`, `endTurn`).
- `src/lib/engine/game.test.ts` — deterministic seeded-dice unit tests.
- `.github/workflows/deploy.yml` — build with `BASE_PATH=/x-space` (repo `x-space`), upload `build/`, deploy Pages on push to `main`. Local verify only.
- `src/lib/stores/game.svelte.ts` — thin Svelte 5 runes wrapper (`$state`) over engine + animation orchestration (view layer; keeps components dumb).
- `src/lib/components/board/Board.svelte`, `Tile.svelte`, `Token.svelte`; `src/lib/components/hud/Hud.svelte`.
- `src/routes/+page.svelte` — Setup screen first; board shown after match start (component swap, no route needed). Replace starter shell.
- `tests/e2e/movement.spec.ts` — new; keep `smoke.spec.ts` (extend if useful).

## Invariants & Edge Cases
- Ring indices 0–27 clockwise are an engine invariant; corners 0/7/14/21.
- Wormhole Beta warp must award Earth payout exactly once; warp never chains (21→7→21 loop guard: warp result is not re-checked).
- Black Hole: landing on 14 while already trapped is impossible (no moves from 14 except escape); escape-on-doubles moves by the roll (double, no Earth pass unless crossing 0).
- Wrap-around payout: exactly one +200 per pass/land even when landing exactly on 0; passing via warp counts once.
- Engine purity: no `Date.now()`/`Math.random` without injection; no DOM.
- Motion: animation never blocks gameplay — state settles immediately, view animates toward it; `prefers-reduced-motion` → instant.
- Mobile 390×844: zero horizontal overflow; HUD docked (above/below board) not overlapping tiles; buttons ≥44px; 2×2 token sub-grid per tile.
- E2E must not blind-sleep: expose settled-state seam (e.g. `data-settled` attr or `data-testid` reflecting engine state) and use web-first assertions; token positions assertable via `data-space` attributes.
- Existing smoke test and verify gates must keep passing; `ssr=false` + static fallback already configured — don't break prerender.

## Verification Plan
- **Unit (Vitest, seeded rng):** 2/3/4-player rotation via `endTurn`; wrap 26→2 with payout; land-on-0 payout; 7→21; 21→7 (+200); trap on 14; doubles escape; fuel escape; turn-3 auto-pay; dice sums in [2,12].
- **E2E (Playwright, built preview, desktop + mobile projects):** start from Setup → pick player count → start; roll until scripted seed positions hit: wrap-around, wormholes both directions, Black Hole trap/escape. Assert settled `data-space` tokens; zero console/page errors.
- **Gates:** iterate with `verify:fast`; one bare `npm run verify` before commit; inspect the three screenshots once against DESIGN-BRIEF via readonly subagent.
- Commit locally with milestone message; no push.