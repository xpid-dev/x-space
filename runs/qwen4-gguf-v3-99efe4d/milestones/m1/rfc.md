# RFC — Milestone 1: Skeleton, Board & Movement POC

## Goal & Non-Goals
**Goal:** Ship the full M1 slice: GitHub Pages workflow, data-driven 28-space board, pure movement engine + Vitest tests, adaptive perimeter board UI with 2×2 token sub-grids + center HUD (shadcn-svelte, Svelte 5 runes), Setup-screen-first flow, animated ship movement honoring `prefers-reduced-motion`, and Playwright E2E asserting settled positions with zero console errors.
**Non-Goals:** No economy (buy/rent/upgrade), no cards, no persistence/localStorage, no audio, no AI, no help screen (M3). Engine API must not pre-bake later-milestone mechanics beyond what M1 tests.

## Key Types & Contracts (`src/lib/engine/types.ts`)
- `SpaceKind = "corner" | "property" | "galaxy" | "card" | "wormhole" | "blackhole"`.
- `Space { index: 0..27; name; kind; colorGroup?; price?; rentTiers? }` — geometry-agnostic: ring index only, **no grid coords in engine**.
- `Player { id; name; credits; position; inBlackHole; blackHoleTurns; isEliminated (stub=false) }`.
- `GameState { players; currentPlayerIndex; dice: [d1,d2] | null; turnCount; rng: seeded? }` — immutable transitions returning new state.
- `rollDiceAndMove(state, roll?)`: accepts an optional injected roll (or injectable RNG) so tests/E2E are deterministic — **trap: 2d6 randomness must be controllable without leaking into production API shape**.
- Rules: `(pos+roll)%28`; +200 on passing/landing 0; wormhole 7↔21 (+200 only when the Beta→Alpha pass crosses Earth); land on 14 → `inBlackHole=true, blackHoleTurns=0`; trapped turn: doubles frees + moves, else fuel-pay, auto-pay at turn 3.
- `endTurn(state)` advances `currentPlayerIndex` across active players.

## Files to Create / Modify
- **Create:** `.github/workflows/deploy.yml` (actions/checkout → setup-node → `npm ci` → `BASE_PATH=/<repo> npm run build` → upload-pages-artifact → deploy-pages on push to `main`); `src/lib/engine/{types.ts,board.ts,game.ts,game.test.ts}`; `src/lib/stores/game.svelte.ts` (runes wrapper: `$state` game, `screen` = `"setup" | "board"`, start/newGame actions — engine stays pure); `src/lib/components/board/` (`Board.svelte`, `Tile.svelte`, `TokenGrid.svelte`, `Token.svelte`, movement animation logic); `src/lib/components/hud/` (`CenterHud.svelte`, dice/roll/end-turn controls); setup screen component; rewrite `src/routes/+page.svelte` to render Setup → board.
- **Modify:** `src/routes/+layout.ts` (keep `ssr=false`), `src/routes/+layout.svelte` (theme wrapper if needed), `tests/e2e/` (extend `smoke.spec.ts`, add `movement.spec.ts`), possibly `playwright.config.ts` (confirm preview baseURL/webServer).
- **Untouched:** `src/lib/components/ui/*`, `scripts/verify.sh`, `screenshot.mjs`, tailwind/biome config (extend `app.css` tokens only).

## Adaptive Geometry (view layer only)
- Pure function `layout.ts` maps ring index → `{top/bottom/left/right side, slot}` so an 8×8 square is one instance, not a hardcode; CSS Grid (`grid-template-areas` or named lines) renders a wide landscape board and a stacked mobile layout with HUD docked. Board fills viewport (`100dvh`, no horizontal overflow at 390×844; tiles ≥44px interactive).
- Center HUD absolutely/grid-placed in the reserved center region at all viewports (Card + Button primitives).

## Invariants & Edge Cases
- Engine: immutable state; no mutation of input; corners exactly 0/7/14/21; 16 properties in 8 pairs; every transition total-deterministic given (state, roll).
- Wrap-around payout fires for passing **and** landing on 0; Beta→Alpha warp collects exactly one +200 (crosses Earth once); no double-pay on 0↔0 landing via warp.
- Wormhole chains: 21→7 must not re-warp the just-landed player into 21 (single warp resolution per move — **trap**).
- Black Hole: doubles escape consumes the turn after moving; auto-pay at `blackHoleTurns>=3`; escaped player starts counting fresh.
- Animation: engine settles first; view animates token along path; `prefers-reduced-motion: reduce` → instant; gameplay never blocks on animation; E2E uses web-first `expect` on `data-testid` settled positions, never sleeps.
- No console/page errors (existing smoke test must keep passing); static build emits `index.html`, `404.html`, `version.json`.

## Verification Plan
1. `npx vitest run src/lib/engine/game.test.ts`: 2/3/4-player rotation; wrap 26→2 + payout; both wormholes (+200 on Beta warp, none on Alpha); Black Hole trap/doubles-escape/paid-escape/auto-pay-at-3; no-mutation checks.
2. `npm run verify:fast` while iterating (check → lint → test → build).
3. Playwright `movement.spec.ts` vs built preview: seeded/deterministic rolls (expose a dev test hook, e.g. `window.__spaceMonopoly.setDice([x,y])` guarded to build, or URL param) → assert settled token `data-testid`s for: movement, wrap-around payout, both wormholes, Black Hole trap + release. Zero console/pageerror; zero horizontal overflow check (`scrollWidth <= innerWidth`) at 390×844.
4. `npm run verify` bare once before commit; inspect desktop/tablet/mobile PNGs via readonly subagent against DESIGN-BRIEF; fix and re-capture once if needed.
5. Local preview sanity of the static build; commit with clear message (no push).