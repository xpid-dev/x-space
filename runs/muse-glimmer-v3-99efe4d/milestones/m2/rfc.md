# RFC — Milestone 2: Core Economy & Upgrades

## Goal & Non-Goals

**Goal:** Complete the playable Monopoly loop on the existing M1 skeleton: buy/pass on landing, automatic rent (System Bonus + development + Galaxy scaling), on-landing Outposts/Starbases, liquidation/bankruptcy, victory, and a scrollable activity log.

**Non-goals:** cards/decks (M3), persistence/audio (M4), AI, trading/auctions, Speed Modifiers, Help screen, property inspector. No new dependencies. `rollDiceAndMove` still never advances the turn; `endTurn` still skips bankrupt players.

## Key Types & Contracts

- `GameState.properties: Record<number, PropertyState>` — new, initialized `{}` in `createGame`. `PropertyState = { ownerId: number; tier: 0|1|2|3|4; mortgaged: boolean }` (tier 0=base, 1–3=Outposts, 4=Starbase). Keyed by space index; look up via `spaceAt`.
- `RollResult.landing: LandingInfo` — computed post-move (after warp) from the settled state; engine transfers **nothing** for rent yet:
  - `{kind:"buy", spaceIndex, price}` — unowned property/galaxy, active player can afford it (unaffordable → `none`, no prompt).
  - `{kind:"upgrade", spaceIndex, nextTier, cost}` — own, unmortgaged, tier<4, affordable; tier 4 additionally requires the full color pair.
  - `{kind:"rent", spaceIndex, ownerId, amount}` — opponent-owned, unmortgaged. View opens the dialog only after animation settles (`!busy`).
- Rent (single canonical helper, never duplicated in UI): `rent = rentTiers[tier] × (ownsFullPair ? 2 : 1)` for properties; `rent = rentByCount[min(galaxyCount, 3)]` for Galaxies (length-4 array, 3+ capped — do **not** index 4). Mortgaged ⇒ 0 / no prompt.
- Economy defaults (documented, engine constants): Outpost cost = `price/2`, Starbase cost = `price`; sell-back = 50% of that tier's cost; mortgage payout = redeem cost = `price/2` (no interest). `buildUpgrade` requires tier 3→4 pair check; `mortgageProperty` requires tier 0.
- Engine actions return `{state, ok, reason?}` (buy/payRent/build/sell/mortgage/redeem) and guard `playerId === currentPlayerIndex`, ownership, affordability. `payRent` moves credits atomically or fails — never partial-pays. `declareBankruptcy(debtorId, creditorId|null)`: player creditor takes debtor's remaining credits + all properties as-is (tiers/mortgages preserved); bank creditor (null) releases all to unowned. Debtor `bankrupt=true`, `credits=0`. `winnerId(state)`: sole non-bankrupt player or null. `endTurn` is a no-op (dice preserved? no — dice cleared, index unchanged) once a winner exists.

## Files to Create / Modify

- `src/lib/engine/types.ts` — `PropertyState`, `LandingInfo`, `properties` on `GameState`, economy constants, action result type.
- `src/lib/engine/economy.ts` (new, pure) — `ownsFullPair`, `galaxyCount`, `calculateRent`, `upgradeCost`, `buyProperty`, `payRent`, `buildUpgrade`, `sellUpgrade`, `mortgageProperty`, `redeemMortgage`, `declareBankruptcy`, `winnerId`.
- `src/lib/engine/game.ts` — init `properties`, compute `landing` in `rollDiceAndMove`, winner guard in `endTurn`. No other M1 semantics touched.
- `src/lib/components/hud/{BuyDialog,UpgradeDialog,LiquidationDialog,VictoryDialog}.svelte` (new) — Bits-UI `Dialog` primitives only, shared motion language, `showClose={false}` on action dialogs.
- `src/lib/components/ui/dialog/{dialog-content,dialog-overlay}.svelte` + `src/app.css` — enter/exit keyframes on `[data-state]` (overlay fade, panel scale/translate), killed under `prefers-reduced-motion: reduce`. Verify Bits-UI exit animation actually plays; fallback: Svelte `transition:fade/scale`.
- `src/routes/+page.svelte` — pending-action state from `lastResult.landing`, engine handlers + log entries, block Roll/End Turn while pending, `?credits=` test seam (see below), log helper without the current `.slice(0,6)` cap.
- `src/lib/components/board/Board.svelte` + `SpaceTile.svelte` — pass `properties`; owner ring/initial badge, tier glyphs (Outposts ▲×tier, Starbase ★), mortgaged dim + `M`; `data-owner-id`/`data-tier` on tiles.
- `src/lib/components/hud/CenterHud.svelte` — replace the `overflow-y-auto` log div with `ScrollArea`; victim of no other change.
- `src/lib/engine/game.test.ts` + new `economy.test.ts`; `tests/e2e/economy.spec.ts` (new); `tests/e2e/movement.spec.ts` — add a `passIfPrompted` helper (Buy dialogs now intercept End Turn on unowned landings).

## Invariants & Edge Cases

- **Immutability:** every transition clones the `properties` map and touched entry; keep the JSON-snapshot test pattern. No Svelte/DOM in `src/lib/engine/`.
- **Existing E2E regression trap:** M1 flows land on unowned spaces (e.g. space 5, 12, 26) — without `passIfPrompted`, End Turn stalls behind the modal. REV-1 wrap-around test must stay green.
- **Liquidation trigger:** only when `payRent` fails on affordability. Player sells upgrades (tier steps down, 50%) or mortgages (tier-0 only) until `payRent` succeeds, else `declareBankruptcy`. Unaffordable Black Hole fuel is **not** liquidation (unchanged M1 behavior).
- **Deterministic E2E economy is impossible with the dice seam alone** (1500 CR vs ≤1900 max rent ⇒ bankruptcy needs dozens of rolls). Add a narrow test seam, matching the `?dice=` precedent: `createGame(count, startingCredits?: number | number[])` (default 1500, all existing tests untouched) + `?credits=1000,10` parsed in `+page.svelte` (malformed ⇒ default). Never advertised in UI.
- **View gating:** dialogs render only when `!busy`; `End Turn` disabled while pending. Victory dialog is non-dismissible except New Match (`startMatch` resets `properties`/pending/log).
- **Reduced motion:** dialog keyframes + token animation both instant under `prefers-reduced-motion`.

## Verification Plan

- **Vitest** (deterministic, injected rollers): rent tiers × pair doubling, development scaling, mortgaged ⇒ no rent, Galaxy 1–4 count cap (3+), buy guards (affordability/ownership/turn), upgrade limits (3 Outposts w/o pair, Starbase pair-gated, sequential tiers), sell-back 50%, mortgage/redeem guards, rent transfer, liquidation → bankruptcy to player vs bank, `winnerId`, `endTurn` skip + winner no-op, immutability.
- **Playwright** (`economy.spec.ts`, both viewports, zero page/console errors): Buy deducts + tile badge; Pass leaves tile unowned; rent auto-transfer incl. doubled pair rent; Galaxy rent by count; on-landing Outpost build + tile icon; `?credits=` liquidation → sell/mortgage → pay; unaffordable liquidation → Bankruptcy → Victory modal + eliminated ship skipped. Run `npm run verify` bare, then inspect the 3 screenshots once.
