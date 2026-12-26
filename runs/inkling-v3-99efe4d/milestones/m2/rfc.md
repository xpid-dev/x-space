# Milestone 2 — Core Economy & Upgrades (RFC)

**Session:** fresh on M1 (acf781b). Read `docs/3-milestone-economy.md`, `docs/1-overview.md`, `docs/ENGINEERING.md`, `src/lib/engine`, `stores/game.svelte.ts`, board/HUD components. M1 movement/warp/Black Hole are the base; every rule below must keep all M1 tests green.

## Goal & Non-Goals
- **Goal:** Buy/Pass dialogs, ownership + rent (System Bonus ×2, Outpost/Starbase scaling, galaxy 1→25/2→50/3→100/4→200), on-landing upgrades (≤3 Outposts, Starbase tier-4 with full pair), liquidation/bankruptcy with turn-order skipping, Victory modal, scrollable HUD activity log.
- **Non-goals:** Cards (M3), trading/auctions (M7), persistence/save-load (M4), Help/names/colors/modifiers (M3), AI. No localStorage in M2 (state is in-memory; `version` bump is forward-compat only).
- **Known-trap to avoid:** engine stays pure + synchronous; all motion is view-layer; `?seed=` replay pattern stays intact.

## Key Types & Contracts (`engine/types.ts`)
- New state shape. Bump `version: 2` in `GameState`:
  - `ownership: Record<number, PropertyOwnership>` — key = space index (properties AND galaxies).
  - `PropertyOwnership = { ownerId: number; outposts: number /* 0..3 */; starbase: boolean }` (galaxies: `{ ownerId, outposts: 0, starbase: false }`).
  - `GameState.winnerIndex: number | null`; `PlayerState.bankrupt: boolean` (default false); `version: 2`.
  - `createGame` initializes `ownership: {}`, `winnerIndex: null` — M1 state was never persisted, so no migration logic in M2 (M4 will add it).
- Engine functions (new file `src/lib/engine/economy.ts`, pure, exported constants):
  - `buyPrice(space)`, `outpostCost(space)` = `round(basePrice*0.35 to 5)`, `starbaseCost(space)` = `round(basePrice*1.6 to 5)`, `OUTPOST_RESELL = STARBASE_RESELL = 0.5`.
  - `baseRent(space)` = `Math.round(rentTiers[0] / 2)`; `tierRent(space, outposts, starbase)`: 0 outposts → base; 1–3 → `rentTiers[0..2]`; starbase → `Math.round(rentTiers[2]*1.6)`. System Bonus (both pair owned) ⇒ final ×2 (any level). Galaxies: `[0,25,50,100,200][galaxiesOwned by owner]`.
  - `upgradeAvailability(state, index)` → `{ canOutpost, canStarbase, outpostCost, starbaseCost, outposts, starbase, systemPairComplete }`.
  - `buyProperty(state, index, playerId=active)`: no-op if not unowned/unaffordable; pays and sets ownership; log entry.
  - `upgradeProperty(state, index, kind="auto")`: validates ownership/limits/pair-unlock/affordability; pays; log entry. Outposts cap 3; Starbase only with both pair owned.
  - `payRent(state, creditorId, amount)`: atomic deduct from active player to creditor; returns `{state, paid: boolean}`.
  - `sellUpgrade(state, index, kind: "outpost"|"starbase")`: 50% back to owner.
  - `mortgageProperty(state, index)`: releases ownership (outposts/starbase lost), pays owner 50% of basePrice.
  - `declareBankruptcy(state, playerId, creditorId)`: active player's remaining credits → creditor; release all their properties (ownership erased); `bankrupt=true`; winner detection (`1 active → winnerIndex`); log entry.
  - `endTurn` (game.ts): advances to next non-bankrupt player; if none remain except the active player is done → `winnerIndex` set. Use `nextActiveIndex` helper shared by `rollDiceAndMove`/`endTurn`.
- Game.ts changes: `endTurn` skips bankrupts; `rollDiceAndMove` log/behavior unchanged; on-landing rent is NOT rolled in engine (UI drives it) — see below.

## Files to Create / Modify
**Create:** `src/lib/engine/economy.ts` (+ `economy.test.ts`); `src/lib/components/dialogs/action-dialog.svelte` (shared overlay/content transition shell), `buy-dialog.svelte`, `upgrade-dialog.svelte`, `liquidation-dialog.svelte`, `victory-dialog.svelte`; these mount in `board.svelte`; `src/lib/components/dialogs/dialog-transitions.css` (or app.css) — same motion language everywhere.
**Modify:** `engine/types.ts` (state shape), `engine/economy.ts`, `engine/game.ts` (`endTurn` skip + winner detection), `stores/game.svelte.ts` (add `buyProperty/upgradeProperty/payRent/sellUpgrade/mortgage/declareBankruptcy` + derived landing prompt), `components/board/space-tile.svelte` (ownership badge + outpost/starbase pips), `components/board/center-hud.svelte` (ScrollArea log with auto-scroll), `components/board/board.svelte` (wire dialogs: Buy/Pass → Upgrade → Liquidation → Victory), `components/board/board.svelte` + `app.css` (dialog keyframes, ownership/tile-marker styles), `game.test.ts`→economy tests, `tests/e2e/*`.
**Untouched:** geometry.ts, rng.ts, board.ts semantics (rentTiers stay; engine derives), movement animation, setup screen, smoke/architecture tests.

## State Flow (post-Move Settle)
1. Roll → animation settles → board computes `landingPrompt` (derived) from `lastMove.to`:
   - Unowned property/galaxy → **BuyDialog** (Buy/Pass). Pass → `endTurn` not called automatically; player ends turn manually? Decision: Pass just closes the dialog and the roll is complete (player stays on tile, may still End Turn). Keep End Turn always available.
   - Owned by active → **UpgradeDialog** (Build Outpost / Build Starbase / Skip). Auto-upgrade allowed at most once per landing.
   - Owned by other → engine `payRent` immediately (auto-transfer) on settle; if `paid` false → **LiquidationDialog**. Log entry either way ("P2 landed on Europa, paid 80 CR to P1").
   - Else (corners/cards) → nothing.
2. Dialog open ⇒ Roll disabled (already `!settled` styling; dialog blocks). Pass/Skip/pay ⇒ dialog closes, board back to normal.
3. After any engine transition, board derives `winnerIndex` → **VictoryDialog** overlay (Victory screen = dialog; M8 confirms).
4. Liquidation: sell upgrade(s)/mortgage until rent affordable → pay; else **Declare Bankruptcy** (creditor = property owner or first active creditor) → bankrupt, credits → creditor, properties released, `endTurn`-skip next (turn advances past bankrupt automatically via `endTurn` when not bankrupt), log entries, VictoryDialog if 1 left.

## Invariants & Edge Cases
- Bankrupt players: skipped in `endTurn`; never owe/earn; never replay rent; tokens hidden? (keep token visible but dimmed — M1 keeps them visible; leave as-is, skip only turn order per spec).
- Bankruptcy during `endTurn`: if the *next* player is bankrupt, loop past them. If only 1 active remains → `winnerIndex` set immediately (not only after endTurn).
- `payRent` when creditorId is a bankrupt player: impossible (released). Guard anyway.
- Upgrade dialog on own property: no double-build per landing — UI disables the button after a build (`lastActionLogId` guard via `lastMove` identity).
- Buy dialog on an unowned Galaxy: same Buy/Pass flow (galaxy = purchasable property).
- Reduced motion: every dialog transition instant (CSS `@media (prefers-reduced-motion: reduce)` equivalents); engine never animates.
- Log: keep bounded (MAX_LOG_ENTRIES=8→12); HUD ScrollArea auto-scrolls to bottom on new entry; log entries are strings (M3 may structure them — keep strings this milestone to stay consistent with M1).
- Regression traps: ownership never mutates during `endTurn`; `version` bump is forward-only; `data-settled` semantics unchanged; existing `center-hud.architecture.test.ts`, `mobile-tiles.architecture.test.ts` (≥8px names etc.) must stay green; ownership markers must not cover tile names/tokens — keep them in the corner band.

## Verification Plan
- **Unit (Vitest, `engine/economy.test.ts` + `game.test.ts`):** rent scaling (base ×2 pair × level), System Bonus doubling, galaxy scaling 1/2/3/4, upgrade limits (≤3 outposts, starbase needs pair, not beyond), buy success/no-funds/already-owned, upgrade success/unaffordable/not-owner, 50% refund on sell (outpost + starbase), mortgage release (outposts lost, 50% paid), bankruptcy (credits → creditor, properties released, player skipped), winner detection (1 active), `endTurn` skipping, `payRent` success/failure atomicity. Keep all 298-line M1 game.test.ts green.
- **E2E (Playwright, viewport-agnostic, seed replay via `?seed=`):** buy dialog appears on landing on unowned property → Buy → ownership badge/border on tile + credits deducted; Pass path → no ownership; upgrade dialog on own-property landing → build → outpost pip visible; liquidation dialog on forced low-credit landing (scripted state via engine replay) → bankruptcy → player skipped; Victory modal — skip in E2E (covered by unit tests); assert zero uncaught errors/console errors (existing `collectErrors` pattern).
- **Manual + screenshots:** `npm run build && npm run screenshot -- --click "[data-testid=start-button]" --wait-for "[data-testid=board]"`, then dialog capture (click roll, wait for dialog testid) to inspect Buy dialog at all three viewports.
- **Gate:** one bare `npm run verify` before commit; no piping.

## Risks / Known Traps
- bits-ui `Dialog` exit transitions: need `data-state="closed"` handling — confirm the primitive supports `open`/`onOpenChange`; fall back to conditional render + CSS `transition` keyed off mounting with `in`/`out` classes (View-Transition not needed); keep `prefers-reduced-motion` instant.
- Dialog stacking: Buy/Upgrade/Liquidation/Victory never open simultaneously — drive via single `dialogKind` state in Board component.
- ScrollArea in center HUD: mobile ≤560px — keep log max-height small (e.g., 96px) with `max-h` clamp so it doesn't push out; verify at 390×844.
- Ownership markers vs tile legibility tests — keep pips ≥ indicator-only (no text under 7px).
- Hotseat: current player name/color always visible in HUD; no cross-player leakage.
