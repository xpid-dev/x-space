# RFC — Milestone 1: Skeleton, Board & Movement POC

## Goal & Non-Goals

**Goal:** Prove the static-SPA pipeline, pure headless engine, and 28-space movement end-to-end: Setup screen first, adaptive perimeter board, animated tokens, wormholes / Earth payout / Black Hole, deterministic unit + E2E coverage, Pages workflow.

**Non-goals (later milestones):** buying/rent/upgrades (M2), cards, names/colors/speed modes (M3), persistence/audio (M4), AI/trading. No store, `localStorage`, or audio in M1. `+page.svelte` holds `$state` only.

**Already done (verify, don't redo):** adapter-static `fallback: '404.html'`, `paths.base` from `BASE_PATH`, `ssr=false` + `prerender=true`, `scripts/write-version.mjs`, `scripts/verify.sh`, Playwright desktop+mobile projects, dark `app.css` tokens, shadcn primitives. Missing: `.github/workflows/deploy.yml`, all of `src/lib/engine/`, real UI, engine/E2E tests.

## Key Types & Contracts

`src/lib/engine/types.ts` — discriminated union by `kind`; every space has `index: 0–27`, `name`:

```ts
type Space = CornerSpace | PropertySpace | GalaxySpace | CardSpace;
CornerSpace   { kind:'corner', corner:'earth'|'wormhole-alpha'|'black-hole'|'wormhole-beta' }
PropertySpace { kind:'property', groupId, groupName, price, rentTiers: readonly number[5], color }
GalaxySpace   { kind:'galaxy', price, rentByCount: readonly number[4] } // M1 stub tiers only
CardSpace     { kind:'card', deck:'anomaly'|'transmission' }
Player        { id, name, color, position, credits, inBlackHole, blackHoleTurns, bankrupt }
GameState     { players, currentPlayerIndex, dice: [number,number] | null }
RollResult    { playerId, dice, from, path: number[], passedEarth, earthPayout, warpedFrom?, warpedTo?, trapped, escaped, finalPosition }
DiceRoller    = () => [number, number]; // default Math.random; injected in tests
```

Constants (exported, single source of truth): `BOARD_SIZE=28`, `EARTH_PAYOUT=200`, `WORMHOLE_OFFSET=14`, `STARTING_CREDITS=1500` (unspecified in spec — documented default, M2 may revisit), `FUEL_ESCAPE_COST=50`.

`game.ts` — pure, immutable returns: `createGame(count: 2|3|4) → GameState`; `rollDiceAndMove(state, roller?) → { state, result }`; `endTurn(state) → GameState`; `payBlackHoleEscape(state) → { state, paid }` (explicit pay, only if trapped & affordable). Ring order from `docs/1-overview.md` §2 (bottom→right→top→left, rhythm *pair→Galaxy→card→pair* per side); card decks alternate `anomaly@4, transmission@11, anomaly@18, transmission@25`. Prices/rent tiers: monotonic, documented defaults only — M2 owns real curves.

Movement rules: `(pos+roll)%28`; +200 once if dice move crosses index 0; landing `7→21`, `21→7` (Beta warp also +200, no second warp, no landing effects on warp target); landing `14` traps (`blackHoleTurns=0`). Trapped roll: doubles escape + move; else no move, `blackHoleTurns++`, auto-pay attempt when it reaches 3. No extra turn on doubles outside Black Hole. `endTurn` skips `bankrupt` players (future-proof).

## Files to Create / Modify

- `src/lib/engine/{types.ts, board.ts, game.ts, game.test.ts}` — `board.ts`: `SPACES: readonly Space[]`, `spaceAt(i)`, geometry-agnostic (no grid coords). Engine: zero Svelte/DOM imports.
- `src/lib/components/board/{Board.svelte, SpaceTile.svelte}`, `src/lib/components/hud/CenterHud.svelte`, `src/lib/components/SetupScreen.svelte` — Svelte 5 runes only; reuse `ui/{button,card,badge}`.
- `src/routes/+page.svelte` — orchestrates `screen: 'setup'|'board'`; no setup-skip path; narrow `?dice=3,4;…` query seam feeding a typed roller queue (never patch `Math.random`).
- `.github/workflows/deploy.yml` — push to `main`: permissions `pages`+`id-token`, concurrency, `BASE_PATH=/<repo>` (empty for `<user>.github.io`), `npm ci` → `npm run build` → `upload-pages-artifact` (`./build`) → `deploy-pages`. Local build/preview only; no remote push.

## Invariants & Edge Cases

- **Layout invariant:** view maps ring → rectangular grid with `cols+rows=16` (so perimeter `2·(cols+rows)−4=28`): `9×7` landscape, `7×9` portrait, `8×8` near-square. Center HUD spans interior cells only — never overlaps tiles or drops below board. Each tile renders a reserved 2×2 token sub-grid (slot = player index) so 4 ships on Earth never overlap.
- **Animation (view layer only):** engine settles synchronously; view steps a per-player `displayedPosition` through `RollResult.path` (~180 ms/step) and disables Roll mid-animation. `prefers-reduced-motion` → instant jump. Timers cleaned up on unmount. E2E waits on settled `data-space` (web-first), never `waitForTimeout`.
- **Purity/validation:** `createGame` throws `RangeError` outside 2–4; roller output validated 1–6 (throw). Earth payout never double-counted (dice-crossing and Beta warp are mutually exclusive). Black Hole re-landing resets `blackHoleTurns=0`; unaffordable turn-3 auto-pay leaves player trapped.
- **Responsive:** `h-dvh` fill, `min-w-0`/`overflow-x: hidden`, ≥44 px controls on mobile; labels must not clip (`Earth`, `Wormhole Alpha`, `Black Hole`, `The Moon`).

## Verification Plan

- **Vitest** (`game.test.ts`, injected roller, 5 s/test): rotation for 2/3/4 players; start state; wrap `26→2` + payout; no payout without crossing; Alpha `7→21`; Beta `21→7` + payout; trap on `14`; trapped non-doubles stay; doubles escape + move; explicit fuel pay; turn-3 auto-pay; invalid count/roller throws; `SPACES` length/order/corners.
- **Playwright** (`tests/e2e/movement.spec.ts`, both projects, zero console/page errors): setup-first → start 2 players → all tokens on Earth; `?dice=` sequences drive Alpha, Beta, wrap, trap, escape; assert settled `data-space` + HUD credits after each; `scrollWidth ≤ innerWidth` at 390×844. Keep existing `smoke.spec.ts`.
- **Gates:** `npm run verify` bare once (check → lint → test → build → e2e → screenshot); confirm `build/{index,404}.html` + `version.json`; inspect the three `.impeccable/review/*.png` against `DESIGN-BRIEF.md`.
