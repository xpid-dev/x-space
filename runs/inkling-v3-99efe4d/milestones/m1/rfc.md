# Milestone 1 RFC — Skeleton, Board & Movement POC

Read-only design. No source edits yet. `.harness/handoff.md` absent, `defects.json` is `[]`.

## Goal & Non-Goals

**Deliver:** `.github/workflows/deploy.yml` (GitHub Pages, local build only — never push); data-driven 28-space board + pure TS engine; Vitest suite; adaptive perimeter board UI (2×2 token sub-grids, center HUD via shadcn Card/Button, mobile 390×844 playable, zero horizontal overflow); Setup screen as first screen; WAAPI-animated ship movement (reduced-motion aware); Playwright E2E (movement, wrap, both wormholes, black hole, zero console/page errors, from Setup).
**Non-goals:** Economy/trading/upgrades (M2), names/colors/speed modifiers (M3), persistence (M4), audio (M4), AI (M6), graphics layer (M5). No new npm deps — everything fits in pre-installed Svelte 5 + shadcn + Tailwind v4 + Playwright.
**Note:** `src/routes/+layout.ts` already has `ssr = false` / `prerender = true`; keep. `svelte.config.js` already wires adapter-static (fallback `404.html`, `paths.base = BASE_PATH || ""`).

## Key Types & Contracts (`src/lib/engine/types.ts`, zero Svelte imports)

```ts
type CornerMechanics = 'earth' | 'wormhole-alpha' | 'black-hole' | 'wormhole-beta';
interface BaseSpace { index: number; name: string; }
interface PropertySpace extends BaseSpace { type: 'property'; group: string; basePrice: number; rentTiers: number[]; }
interface GalaxySpace extends BaseSpace { type: 'galaxy'; group: string; }
interface CardSpace extends BaseSpace { type: 'card'; deck: 'anomaly' | 'transmission'; }
interface CornerSpace extends BaseSpace { type: 'corner'; mechanic: CornerMechanics; }
type Space = PropertySpace | GalaxySpace | CardSpace | CornerSpace;

interface PlayerState { id: number; name: string; position: number; credits: number; inBlackHole: boolean; blackHoleTurns: number; }
interface GameState { version: 1; players: PlayerState[]; currentPlayerIndex: number; dice: {first:number;second:number;total:number} | null; lastMove: MoveRecord | null; log: string[]; }
interface MoveRecord { from: number; to: number; path: number[]; earthCredits: number; roll: number; dice: [number,number]; landedOn: number; warped: boolean; trapped: boolean; }

createGame(playerCount: 2|3|4, opts?: { seed?: number }): GameState   // players at space 0, 1000 credits each, active 0
rollDiceAndMove(state, rng?: () => number): GameState                // advances +200 earth credit, wormhole warp, trap
payBlackHoleFuel(state, opts?: { fuelCost?: number }): GameState     // explicit escape; no-op if not trapped or unaffordable
endTurn(state): GameState                                             // advances currentPlayerIndex, wraps
```

**Board layout (clockwise ring, corner indices 0/7/14/21):** 0 Earth; 7 Wormhole Alpha (7→21); 14 Black Hole (trap); 21 Wormhole Beta (21→7, passing Earth → +200). 8 sides of 6 tiles, rhythm 2-prop → Galaxy → Card → 2-prop. Sequence: 0 Earth | 1 Mercury 2 Venus | 3 Andromeda | 4 anom. | 5 Mars 6 Phobos | 7 WH-A | 8 Ceres 9 Vesta | 10 Whirlpool | 11 transmission | 12 Jupiter 13 Europa | 14 Black Hole | 15 Saturn 16 Titan | 17 Sombrero | 18 anom. | 19 Uranus 20 Neptune | 21 WH-B | 22 Pluto 23 Eris | 24 Triangulum | 25 transmission | 26 Orbital Gateway 27 The Moon. 16 properties / 4 galaxies / 4 cards / 4 corners = 28 ✓ (geometry-agnostic; positions are view-layer).

**Move rules (pure, deterministic given rng):** roll 2d6 (`d = floor(r*6)+1` ×2); step from `pos` clockwise; +200 if path touches space 0; if final cell is 7 → warp to 21 (no Earth credit); if final is 21 → warp to 7 (passes 0 → +200 once); final cell 14 → `inBlackHole=true, blackHoleTurns=0`. **Trapped turns:** roll 2d6 — doubles → free + move (full rules); else if `blackHoleTurns ≥ 2` (3rd trapped turn) → auto-pay fuel 150 (if affordable) → free, no move; else stay trapped, `blackHoleTurns++`, no move. Explicit `payBlackHoleFuel` frees without moving (fuel 150 default, documented design decision). `endTurn` keeps last dice visible. Immutability: input state never mutated.

**RNG seam:** `src/lib/engine/rng.ts` — `mulberry32(seed)`, `createRng(seed)` (no `Math.random` inside the engine). Store holds the rng instance across rolls; default `randomRng`. E2E derives expected outcomes by re-importing the engine with the same seed.

## Files to Create / Modify

**Create:** `src/lib/engine/types.ts`, `board.ts`, `rng.ts`, `game.ts`, `game.test.ts`; `src/lib/stores/game.svelte.ts` (+ `$state` types); `src/lib/components/setup-screen.svelte`; `src/lib/components/board/{board,space-tile,token,center-hud,geometry}.svelte/ts`; `.github/workflows/deploy.yml`; `tests/e2e/movement.spec.ts`; `.harness/` (already gitignored).
**Modify:** `src/routes/+page.svelte` (Setup-first shell → board); `src/app.css` (tokens, keyframes for screen transitions, starfield accent, `prefers-reduced-motion` fallbacks); `tests/e2e/smoke.spec.ts` (keep — verify no regression).
**Unchanged:** existing `ui/` primitives; `svelte.config.js` (already correct); `+layout.ts`; `+layout.svelte` (+ maybe a star bulk). No changes to engine test contract elsewhere.

**Geometry (view layer only):** fractional 8×8 CSS grid (corners at (0,0)/(0,7)/(7,0)/(7,7); edges 6 cells; 6×6 center void for HUD) filling viewport via `h-dvh w-full`. Same topology fills landscape and portrait — fractional tracks, not a fixed square; side-edge tiles switch to vertical text when cells narrow (`writing-mode` + clamp fonts). Tokens absolutely positioned over board, centers computed from tile rects (ResizeObserver); side-tile 2×2 grids ~12–16px cells on mobile; HUD (Card+Buttons, h-12 ≥44px) sits in the center void — never spills onto tiles or below the board. Board fills viewport per DESIGN-BRIEF; no dead margins.

**Deploy workflow:** `on: push [main] + workflow_dispatch`; `permissions: pages: write, id-token: write`; `npm ci → npm run build` with `BASE_PATH=/x-space` → `actions/configure-pages@v5` + `upload-pages-artifact@v3` (path `build/`) → `actions/deploy-pages@v4`. Verify locally: `build/index.html` + `build/404.html` + `build/version.json` all exist.

**Animation (view-layer):** tokens absolutely positioned; on roll, WAAPI `token.animate(steps[], {duration, easing:'ease-in-out'})` with keyframes = cell centers of each path entry (skip when `prefers-reduced-motion: reduce` → settle instantly). `data-space` set from engine state immediately; `data-settled="true"` set when animation promise resolves (instant under reduced motion). Roll button disabled during animation; never block gameplay on motion. Screen transition + setup→board fade via CSS keyframes, reduced-motion aware.

**E2E seed seam (typed):** URL query `?seed=<int>` read by the Setup screen at mount and stored in the store; game created with that seed; also `data-testid`s (`setup-screen`, `board`, `token-<id>`, `roll-button`, `end-turn-button`, `dice-display`, `hud-player`). No `Math.random` anywhere in engine/store. Setup stays the only path to the board (no auto-start).

## Invariants & Edge Cases

- Engine never mutates input; `version: 1` set; no localStorage yet (M4). Disabled input states: trapped player cannot roll-freely (no escape button shown when untrapped); `payBlackHoleFuel` is a no-op (returns equal state) when not trapped or unaffordable — never throws mid-UI.
- Earth credit +200 is awarded once even when path lands on 0 exactly (contact, not landing-vs-passing). Wormhole warp path crosses Earth (21→7) → +200 exactly once; 7→21 passes no Earth → no credit.
- Black Hole trapped-turn arithmetic documented above (3rd turn = `blackHoleTurns` reaches `2` on the trapped turn: survived 2 → auto-pay on 3rd). Clear wording: `blackHoleTurns` counts survived trapped turns; `blackHoleTurns ≥ 2` on a trapped roll → auto-pay.
- E2E seeds hardcoded after local scratch runs with engine import; never re-derived inside the test via DOM dice.
- Access: zero console/page errors asserted each spec; zero horizontal overflow via Playwright evaluate; `smoke.spec.ts` keeps working unmodified in BOTH projects (desktop + mobile-chromium).
- Trap → endTurn ordering: trap consumes the landing turn; the player still clicks End Turn manually. Roll while inBlackHole is supported (it's the escape mechanism); End Turn from black-hole is allowed.
- Rolls cannot land a trapped player somewhere weird (14→14 impossible, rolls 2–12).

## Verification Plan

- Unit: `npx vitest run src/lib/engine/game.test.ts` — createGame (2/3/4) rotation, 26→2 wrap + Earth +200, wormhole 7→21 (no +200), 21→7 (warp + Earth +200), landing-on-0 single payout, trap 14 → doubles escape, non-doubles stay + blackHoleTurns++, turn-3 auto-pay fuel + free, `payBlackHoleFuel` and unaffordable no-op, explicit `endTurn` wrap (2/3/4 players), immutability of input state, scripted RNG.
- E2E (`tests/e2e/movement.spec.ts`), seeded, both projects: Setup→Board transition → tokens on 0; rolled movement via scripted seed → assert `data-space` + `data-settled` + HUD credits + dice display; wrap-around (+200); wormhole A; wormhole B; black hole (trapped state visible) + trapped doubles escape or auto-pay per seed; Zero overflow via `document.documentElement.scrollWidth` vs `innerWidth`; zero console/page errors everywhere. Web-first assertions, no `waitForTimeout`, no blind sleep.
- Final gate: `npm run verify` bare (check → lint → test → build → e2e → screenshot). Inspect `.impeccable/review/{desktop,tablet,mobile}.png` (DESIGN-BRIEF, via readonly subagent, PNG bytes off-context). Confirm `build/{index.html,404.html,version.json}` exist. Commit milestone.
