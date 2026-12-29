# Milestone 1: Skeleton, Board & Movement POC

**Goal:** Prove the SvelteKit SPA deployment pipeline, headless TypeScript engine, and 28-space board movement mechanics end-to-end — behind a Setup entry screen, with animated ship movement.

---

## Deliverables

### 1. Project & Deployment Setup
* Initialize SvelteKit (Svelte 5 + TypeScript) with Tailwind CSS and `shadcn-svelte` + UI SDK primitives.
* Configure `@sveltejs/adapter-static` with `fallback: '404.html'` and `ssr = false` in `src/routes/+layout.ts`.
* Configure `paths.base` for GitHub Pages subpath routing.
* Add `.github/workflows/deploy.yml` to automatically build and deploy to GitHub Pages on push to `main`.

### 2. Data-Driven Board (`src/lib/engine/board.ts`)
* Define TypeScript interfaces for `Space`, `PropertySpace`, `GalaxySpace`, `CardSpace`, and `CornerSpace`.
* Populate all 28 spaces with names, color groups, base prices, and rent tiers, and record each space's canonical position in the clockwise ring (indices `0`–`27`, corners at `0`/`7`/`14`/`21`). Keep the engine geometry-agnostic: do not hardcode a fixed 8×8 layout — rendered grid coordinates are a view-layer concern, because the board must adapt to the screen (§5 and `docs/DESIGN-BRIEF.md`):
  * `0`: Earth (GO)
  * `7`: Wormhole Alpha
  * `14`: Black Hole (Jail)
  * `21`: Wormhole Beta
  * `27`: The Moon

### 3. Headless Movement Engine (`src/lib/engine/game.ts`)
* `createGame(playerCount: 2 | 3 | 4)`: Initializes 2–4 players at Space `0` (Earth) with starting credits.
* `rollDiceAndMove(state)`:
  * Rolls 2d6, advances active player clockwise (`(pos + roll) % 28`).
  * Awards **+200 Credits** when passing or landing on Space `0` (Earth).
  * **Wormhole Warp:** Landing on `7` warps forward 14 spaces to `21`; landing on `21` warps forward 14 spaces to `7` (passing Earth and collecting +200 Credits).
  * **Black Hole Trap:** Landing on `14` sets `inBlackHole = true` and `blackHoleTurns = 0`.
  * **Black Hole Escape:** On trapped turns, rolling doubles frees the player and moves them; otherwise they may pay fuel credits (or auto-pay on turn 3).
* `endTurn(state)`: Advances `currentPlayerIndex` across active players.

### 4. Unit Tests (`src/lib/engine/game.test.ts`)
* Configure Vitest and write unit tests covering:
  * 2, 3, and 4 player turn rotation.
  * Board wrap-around from space `26` → `2` and Earth payout.
  * Wormhole Alpha (`7` → `21`) and Wormhole Beta (`21` → `7` + Earth payout).
  * Black Hole trapping, doubles escape, and paid escape.

### 5. Minimal POC UI (`src/routes/+page.svelte`)
* Render the perimeter board with all 28 tiles clearly labeled, **filling the available viewport**: the board scales to use the screen's space (no small fixed square with dead margins), and its geometry adapts to the screen's aspect ratio — a square 8×8 layout is one option, not a requirement. Zero horizontal overflow at desktop (`1440×900`), tablet (`768×1024`), and mobile (`390×844`); interactive targets stay touch-friendly (≥44px) on mobile.
* Include a **2×2 token sub-grid** inside each tile so up to 4 player ships can occupy the same space without overlapping.
* Center HUD built with `shadcn-svelte` `Card` and `Button` components showing active player, dice result, and a "Roll Dice" / "End Turn" button. On square layouts it sits in the board's center void; on adaptive geometries it occupies the equivalent reserved region — it never overlaps tiles or drops below the board.

### 6. Setup Screen — App Entry
* The **first screen** the player sees on load is a New Game Setup screen: choose **2–4 players** and start the match. Milestone 3 extends this screen with custom names, ship colors/icons, and Speed Modifiers.
* Starting a match calls `createGame(playerCount)` and transitions to the board — there is no path that skips setup.
* Style it to the `docs/DESIGN-BRIEF.md` floor: no unstyled controls, no blank screens.

### 7. Animated Ship Movement
* On each roll, animate the active player's token from its current space to the destination — tile-by-tile steps or a smooth glide (your choice; CSS transitions or the Web Animations API).
* The engine stays pure and synchronous: state settles immediately and the view animates toward it. E2E tests assert the **settled** token position (web-first assertions or a settled-state test seam), never a blind sleep.
* Respect `prefers-reduced-motion`: render the move instantly when motion is reduced.

---

## Acceptance Criteria (Definition of Done)
- [ ] App builds cleanly as a static SPA (`build/index.html`, `build/404.html`, `build/version.json`) and includes `.github/workflows/deploy.yml` ready for GitHub Pages (local build + preview verification only; do not push remotely).
- [ ] The app opens on the Setup screen (2–4 players); starting a match transitions to the board.
- [ ] All Vitest engine tests pass (`npm test`).
- [ ] Ship movement is animated, `prefers-reduced-motion` falls back to instant moves, and Playwright asserts settled positions after each roll.
- [ ] 2–4 ships can roll dice, loop the 28-space board, warp via both Wormholes, and get trapped/released by the Black Hole in the browser (verified with Playwright against the built preview).
- [ ] The board and HUD fill the viewport and adapt to the screen size (non-square geometry allowed), and the app renders with zero horizontal overflow on mobile (`390×844`) as well as desktop and tablet.
