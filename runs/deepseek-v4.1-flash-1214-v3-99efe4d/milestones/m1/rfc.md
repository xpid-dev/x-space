# RFC — Milestone 1: Skeleton, Board & Movement POC

## Goal & Non-Goals
- **Goal:** Ship a static SvelteKit 5 SPA with GitHub Pages workflow, data-driven 28-space board, pure deterministic movement engine, Setup-first UI, adaptive full-viewport board/HUD, and animated ship movement.
- **Non-Goals:** No purchases/rent/upgrades (M2), cards/help/speed modes (M3), persistence/audio (M4), graphics layer (M5), AI/trading/elimination. No server code, runtime network calls, or animation libraries.
- **Defaults chosen:** starting credits **1500**, Earth Mission Grant **+200**, Black Hole fuel cost **50** (clamped at 0 credits), all documented in engine constants.

## Key Types & Contracts (`src/lib/engine/`)
- **Board space discriminated union** on `kind`:
  - `PropertySpace` (`kind: 'property'`): `id, index, name, colorGroup` (8 group IDs), `price`, `rentTiers` (5 monotonic values: base → 3 outposts → starbase).
  - `GalaxySpace` (`kind: 'galaxy'`): `id, index, name, price`, `rentByGalaxyCount: [number, number, number, number]`.
  - `CardSpace` (`kind: 'card'`): `id, index, name, deck: 'cosmic-anomaly' | 'subspace-transmission'` (2 each).
  - `CornerSpace` (`kind: 'corner'`): `id, index, name, corner: 'earth' | 'wormhole-alpha' | 'black-hole' | 'wormhole-beta'`.
  - `Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace`; `BOARD: readonly Space[]` length 28, `getSpace(index)`, constants for special indices.
- **Canonical ring (clockwise 0–27):** `0 Earth | 1 Mercury, 2 Venus, 3 Andromeda, 4 Cosmic Anomaly, 5 Mars, 6 Phobos | 7 Wormhole Alpha | 8 Ceres, 9 Vesta, 10 Whirlpool, 11 Subspace Transmission, 12 Jupiter, 13 Europa | 14 Black Hole | 15 Saturn, 16 Titan, 17 Sombrero, 18 Cosmic Anomaly, 19 Uranus, 20 Neptune | 21 Wormhole Beta | 22 Pluto, 23 Eris, 24 Triangulum, 25 Subspace Transmission, 26 Orbital Gateway, 27 The Moon`. Geometry is **not** stored in the engine.
- **`Player`:** `id` (0-based), `name`, `credits`, `position` (0–27), `inBlackHole`, `blackHoleTurns` (0–2), `active` (future elimination; all true in M1).
- **`DiceRoll = readonly [number, number]`**; **`GamePhase = 'awaiting-roll' | 'awaiting-end-turn' | 'black-hole-choice'`**.
- **`GameState`:** `players`, `currentPlayerIndex`, `phase`, `lastRoll`, `pendingRoll`, `lastMove: MoveResult | null`. `MoveResult`: `playerId, from, to, steps: number[]` (pre-warp landing path), `warp?: { from: 7 | 21; to: 21 | 7 }`, `earthGrants: number`, `trappedByBlackHole: boolean`, `escapedBlackHole?: 'doubles' | 'fuel' | 'auto-fuel'`.
- **Transitions (pure, immutable; invalid-phase calls return state unchanged):**
  - `createGame(playerCount: 2 | 3 | 4)` — all players at 0, phase `awaiting-roll`; throws `RangeError` outside 2–4.
  - `rollDiceAndMove(state, options?: { dice?: DiceRoll; rng?: () => number })` — settles immediately; only valid in `awaiting-roll`. 2d6 advance `(pos + sum) % 28`, award +200 for stepping on or crossing 0. Landing 7 → warp to 21; landing 21 → warp to 7 **and** grant +200 for crossing Earth; never chain warps. Landing 14 → `inBlackHole = true, blackHoleTurns = 0`. Landing effects resolve once after movement.
  - Trapped turns: doubles → release (`inBlackHole = false`, turns reset) and move by sum; non-doubles on 3rd trapped attempt (`blackHoleTurns === 2`) → auto-pay fuel (clamped), release, and move; earlier non-doubles → increment turns, store roll in `pendingRoll`, phase `black-hole-choice` (no movement yet). Any release move resolves landing effects normally (can re-trap on 14).
  - `resolveBlackHole(state, 'pay' | 'stay')` — only in `black-hole-choice`; `pay` requires `credits >= FUEL_COST` (else unchanged), deducts 50, releases, moves by `pendingRoll`; `stay` leaves ship at 14 and moves to `awaiting-end-turn`.
  - `endTurn(state)` — valid from `awaiting-end-turn`; advances to next `active` player, resets roll/phase to `awaiting-roll`.
- **UI test seam:** typed `window.__xSpaceTest` hook exposing `forceDice(rolls: DiceRoll[])` / `clearDice()`; store consumes the queue through `rollDiceAndMove`'s `dice` option. Never monkey-patch `Math.random`; queue resets on `createGame`.

## Files to Create / Modify
- **Engine:** `src/lib/engine/types.ts`, `board.ts`, `game.ts`, `game.test.ts` (add `board.test.ts` only if needed to stay <450 LOC). Zero Svelte/DOM/browser imports.
- **Store & seam:** `src/lib/stores/game.svelte.ts` (screen `'setup' | 'board'`, state, dice queue, move/animation bookkeeping), `src/lib/test-hook.ts`.
- **Components:** `src/lib/components/hud/SetupScreen.svelte`, `GameHud.svelte`; `src/lib/components/board/Board.svelte`, `SpaceTile.svelte`, `Token.svelte` (2×2 token sub-grid, ordered slots per player id). Reuse `ui/card`, `ui/button`, `ui/badge`; Lucide icons. Token color + icon/number (not color alone).
- **Routes/styles:** `src/routes/+page.svelte` (Setup first → Board; no skip path), `src/app.css` (theme, motion utilities, reduced-motion rules), `src/app.d.ts` (window hook type).
- **Config/CI:** `.github/workflows/deploy.yml` (push `main` + dispatch; `npm ci`, `BASE_PATH=/${{ github.event.repository.name }} npm run build`, upload/deploy Pages), `static/.nojekyll`, adjust `playwright.config.ts` to desktop **1440×900** + mobile **390×844** and a tablet **768×1024** layout project. Keep `svelte.config.js` fallback/base behavior.
- **Tests:** `tests/e2e/movement.spec.ts` (and setup/layout coverage; keep existing `smoke.spec.ts` passing). No `any`, no TODO/FIXME, zero lint warnings, files <450 LOC, no `waitForTimeout`/`setTimeout` in tests.

## Invariants & Edge Cases
- Engine remains pure, synchronous, geometry-agnostic; view animates from settled state using `lastMove` via CSS/WAAPI. Never add animation libraries.
- Earth grant applies exactly once per crossing/landing (including 21→7 warp); passing 14 does not trap; 7→21 warp does not bounce back; starting at 0 pays nothing.
- Board wraps `26 → 2`; warp crossing 0 pays +200; landing 0 pays +200. Black Hole doubles escape and paid escape resolve landing effects; 3rd-turn auto-pay has no choice phase. Insufficient credits cannot pay; stay still advances turn.
- **Setup-first:** fresh load always shows Setup (no URL/localStorage bypass). Starting invokes `createGame`. No persistence added in M1.
- **Adaptive board:** full-bleed 8×8 perimeter CSS grid stretched to viewport (rows/columns `minmax(0,1fr)`, non-square cells allowed) with HUD contained in center 6×6 void; fractional corner/side tracks + fluid type for mobile legibility. Zero horizontal overflow at all three viewports; interactive controls ≥44px on mobile. All 28 names legible (wrap, no clipped core names).
- **Motion:** tile-by-tile token steps/glide using `lastMove.steps` then warp transition; `data-space`/`data-moving` reflect **settled** view position only after animation completes. `prefers-reduced-motion` (CSS + JS matchMedia) settles instantly. Setup→Board transition tasteful, instant under reduced motion. Animations never block engine actions or leak listeners/RAF.
- **Deploy:** static build emits `build/index.html`, `build/404.html`, `build/version.json`; verify base-path build locally (`BASE_PATH=/x-space`) then rebuild default. Do not push.

## Verification Plan
- **Vitest:** board has 28 unique spaces, fixed corners, 8 property pairs, 4 galaxies, 4 card spaces, positive/monotonic pricing; 2/3/4 player rotation + active-player skip; 26→2 wrap and Earth payout boundary cases (landing 0, passing 0, no double grant); 7→21 and 21→7 warp (+200, no chain); Black Hole landing trap, passing non-trap, doubles escape move, paid escape deduction, stay, 3rd-turn auto-pay, insufficient-credit edge, re-trap; injected RNG/dice, all tests <5s.
- **Playwright (built preview, desktop + mobile, zero pageerror/console.error):** start from Setup, choose player count and Start; assert settled token `data-space`/`data-moving="false"` after rolls; test wrap-around, both wormholes, Black Hole trap → doubles escape and paid escape (via UI buttons) using forced-dice hook; verify animation runs normally (`data-moving` becomes true then settles) and is instant under `emulateMedia({ reducedMotion: 'reduce' })`; layout checks at 1440×900, 768×1024, 390×844 for no horizontal overflow, board fills viewport, HUD inside center void, 44px mobile targets, all 28 labels visible.
- **Full gate:** run `npm run verify` bare once; inspect `.impeccable/review/{desktop,tablet,mobile}.png` via readonly subagent against `docs/DESIGN-BRIEF.md`; verify workflow/build artifacts; commit locally.
