# RFC — Milestone 2: Core Economy & Upgrades

## Goal
Complete the Monopoly loop on top of M1: buy/pass prompts (Dialog, shared motion language,
reduced-motion aware), automatic rent (System Bonus 2×, upgrade scaling, Galaxy scaling),
on-landing Outposts/Starbase with tile icons, liquidation/bankruptcy/elimination, victory
detection + modal, and a scrollable activity log (`ScrollArea`) in the center HUD.

## Non-Goals
Card decks, speed modifiers, custom names/colors/icons (M3+), persistence (M4), trading,
AI, audio. No changes to board data (`board.ts` ring order/prices stay frozen; existing
board.test.ts must pass unmodified). No new npm dependencies needed.

## Key Types & Contracts (engine, pure TS)
`types.ts` additions:
- `GameState` gains: `owners: Readonly<Record<number, number>>` (spaceIndex → playerId, absent = unowned),
  `upgrades: Readonly<Record<number, number>>` (0–3 outposts; 4 = Starbase),
  `mortgaged: Readonly<Record<number, boolean>>`, `log: readonly LogEntry[]`,
  `winner: number | null`. `Player.isEliminated` becomes live.
- `LogEntry { id: number; turn: number; text: string }` — engine-appended, view renders.
- `LandingDecision` discriminated union returned by a new pure `resolveLanding(state)`:
  `{ kind: "none" } | { kind: "buy", index } | { kind: "rent", index, amount, creditor } | { kind: "upgrade", index, canStarbase }`.
  Engine computes; it never blocks — the store decides when to show dialogs.

New module `src/lib/engine/economy.ts` (keeps game.ts small; ~200 LOC):
- `computeRent(state, index, payerId)`: property → `rentTiers[min(level,3)] × (ownsFullPair ? 2 : 1)`,
  mortgaged properties collect 0; Galaxy → `GALAXY_RENT[ownedCount]` = [25, 50, 100, 200].
- `buyProperty(state, index)` — throws unless unowned & affordable check done by caller; appends log.
- `payRent(state, creditorId)` — if payer can't afford: returns state with a
  `liquidation: { creditorId, owed }` pending block on GameState (pure flag, store renders dialog);
  `sellUpgrade(state, index)`, `mortgageProperty(state, index)` at 50%; `declareBankruptcy(state)` →
  `isEliminated = true`, credits to creditor, properties released unowned + unmortgaged, upgrades destroyed.
- `buildUpgrade(state, index, "outpost" | "starbase")` — cost = price/2 per outpost (rounded),
  Starbase = full price, only when pair fully owned; caps: 3 outposts → Starbase replaces tier-3 slot
  (level 4). Sell-back always 50% of purchase price.
- `checkVictory(state)` — sets `winner` when ≤1 non-eliminated player remains.
- `endTurn` (game.ts) advances to next **non-eliminated** player; skips all but final winner's turn cleanly.
- Bankruptcy also applies to unpaid Black Hole fuel/auto-pay (credits floor rule: allow negative only
  via liquidation flow, mirroring rent).

## Store & View Layer
- `game.svelte.ts`: `TurnPhase` becomes `"awaitingRoll" | "resolving" | "awaitingEndTurn"`; after
  `roll()` engine moves + appends log, store derives `LandingDecision` → opens Buy/Upgrade dialog
  (auto-applies rent transfer or opens Liquidation dialog when unaffordable). New actions:
  `buy/pass/confirmRent/build/sell/mortgage/declareBankruptcy/dismissUpgrade`. MovementEvent unchanged
  (animation never blocks gameplay; dialog may open over flight).
- `components/hud/dialogs/`: `ActionDialog.svelte` (shared overlay+panel transition wrapper — CSS
  keyframes keyed off bits-ui open state, `@media (prefers-reduced-motion: reduce)` instant),
  `BuyDialog.svelte`, `UpgradeDialog.svelte`, `LiquidationDialog.svelte`, `VictoryDialog.svelte`.
- `components/hud/ActivityLog.svelte` — `ScrollArea`, newest-last auto-scroll, inside HudPanel center.
- `board/Tile.svelte` + `visuals.ts`: owner color ring/badge (per-player palette by id, M2-local),
  upgrade pips (◆ outposts, ★ Starbase) that never obscure name or tokens.

## Invariants & Edge Cases
- All M1 unit + E2E tests keep passing unchanged (GameState shape additions are additive; `createGame` initializes them).
- No rent on own property; warp destinations (7↔21) are wormhole spaces → no landing effects; Black Hole landing = fuel path only.
- Buying requires credits ≥ price; Pass leaves property unowned (no auctions in M2).
- Eliminated players: skipped in rotation, excluded from Galaxy counts/pair bonuses, panels dim.
- Victory modal blocks roll/end-turn; only resetToSetup exits it.
- Log entries never duplicated across re-renders (id-keyed); Ratchets stay at 0.

## Verification Plan
- Vitest (`economy.test.ts` + extended `game.test.ts`): rent tiers × pair doubling, Galaxy 1–4 scaling,
  buy/pass guards, upgrade caps + Starbase lock, sell/mortgage at 50%, rent-driven liquidation,
  bankruptcy transfer/release/skip, victory detection, log append correctness, state immutability.
- Playwright (`tests/e2e/economy.spec.ts`, extended `support.ts` with dialog helpers + data-testids
  `buy-button/pass-button/confirm-rent-button/upgrade-build-*/activity-log/victory-modal`): 2-player
  buy → land-on-enemy → rent paid; forced bankruptcy → victory modal; log visibility; desktop+mobile.
- Final: `npm run verify` bare; one screenshot pass (desktop/tablet/mobile) inspected via readonly subagent.
