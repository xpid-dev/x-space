# Milestone 2 Handoff — Core Economy & Upgrades

## What shipped
- Pure engine economy in `src/lib/engine/economy.ts` (ownership, rents, System Bonus 2× pair, galaxy 1–4 scaling, upgrade cost `round(price/2)` / sell `floor(cost/2)` / mortgage `floor(price/2)`, on-landing buy/upgrade resolution) and `liquidation.ts` (sell upgrade, mortgage, settle debt, bankruptcy/asset release). `turn.ts` holds `nextActivePlayerIndex`.
- `types.ts` extended: `Player.bankrupt`, `Ownership` (`ownerId`, `level` 0–4, `mortgaged`), `PendingDebt`, `PendingPrompt`, `GameEvent`, phases `buy-decision | upgrade-decision | liquidation | game-over`; `GameState` has `ownership`, `debt`, `pendingPrompt`, `winnerId`, `lastEvent`.
- `game.ts`: landing pipes through economy after warp/Black Hole; bankruptcy advances to next active player (`awaiting-roll`) or sets `winnerId` + `game-over`; all actions guard `game-over`.
- `game.svelte.ts`: `loadState` test seam, `winner`, economy actions (`buy`, `upgrade`, `sellUpgrade`, `mortgage`, `declareBankruptcy`), rich `GameEvent` logging (60-entry cap, tones incl. victory).
- UI: `SpaceTile` owner badge P1–P4, colored border/glow, Outpost count + Starbase icon, mortgaged lock/stripes; `BuyDialog`, `UpgradeDialog`, `LiquidationDialog`, `VictoryModal` share `ActionDialog` + CSS enter/exit keyframes (Web `scale` not `transform`, so Tailwind v4 `translate` centering stays intact); `ActivityLog` uses `ScrollArea` in center HUD; `GameHud` phase labels + `OUT` bankrupt roster chips.

## Invariants & gotchas
- Unaffordable unowned spaces → no prompt (`awaiting-end-turn`), credits untouched. Unaffordable Black Hole fuel fee (manual `pay` or third-turn auto-launch) enters `liquidation` with full 50 CR `PendingDebt { reason: "fuel", creditorId: null, escape: "fuel" | "auto-fuel" }` and keeps `pendingRoll`; never clamp credits or disable Pay. No fuel fee is due if the player chooses `stay`.
- Liquidation invariant: credits stay until `settleDebtIfCovered`; `debt.amount` is full owed; fuel settlement deducts the fee then resumes the pending launch via `continueFuelDebtRelease` (applies landing economy/rent); `declareBankruptcy` transfers remaining credits and releases assets.
- Mortgaging requires level 0 (sell upgrades first); mortgaged assets charge 0 rent. Galaxy pair bonus uses owned-galaxy count including mortgaged ones.
- Upgrades keep `upgrade-decision` while another build is legal + affordable; pair required only for tier 4.
- Tile layout: keep label and 2×2 token sub-grid rects disjoint (permanent `layout.spec.ts` check); labels ≥8.5px, touch targets ≥44px, mobile 390×844 floor.
- Action dialogs animate with opacity/`scale`/`filter` only; reduced-motion kills animations; dialog content fits `100dvh − 1.5rem`.

## Test seams & gates
- Unit: 82 tests across `src/lib/engine/{board,game,economy,liquidation,blackhole}.test.ts` + `layout.test.ts` (fuel shortfall/manual settle/auto-fuel bankruptcy regressions in `blackhole.test.ts` + `liquidation.test.ts`).
- E2E: 66 tests (22 specs/tests × 3 projects): adds `tests/e2e/fuel-liquidation.spec.ts` (manual pay → liquidation → sell → launch; auto-fuel shortfall → bankruptcy skip) and permanent check `REV-1-fuel-fee-liquidation` in `defects.json`.
- Helpers: `tests/e2e/helpers.ts` has `passPurchase`, `finishUpgrade`, `loadState` (via `window.__xSpaceTest.loadState`). Existing M1 paths call `passPurchase` after buying decisions.
- `defects.json` now has 3 permanent checks (QA-1, QA-2, REV-1). Final gate: `npm run verify` bare → inspect `.impeccable/review/{desktop,tablet,mobile}.png`.
