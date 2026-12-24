# RFC — Milestone 2: Core Economy & Upgrades

## Goal & Non-Goals
**Deliver:** Buy/Pass on unowned property; automatic rent (pair doubling, upgrade tiers, Galaxy scaling); on-landing upgrades (3 Outposts → Starbase gated on color pair); liquidation (sell upgrades/mortgage at 50%), bankruptcy elimination with creditor transfer + turn skipping; Victory modal; scrollable activity log. All with one shared dialog motion language honoring `prefers-reduced-motion`.
**Non-goals:** localStorage persistence (M4), cards/speed modes (M3), auctions/trading (M8), audio (M4), Property Inspector. M1 movement/warp/black-hole behavior and all 36 unit + 20 E2E tests stay green.

## Key Types & Contracts (pure engine, `src/lib/engine/`)
- `types.ts` extensions (additive, no breaking changes to M1 fields):
  - `UpgradeLevel = 0 | 1 | 2 | 3 | "starbase"`; `PropertyRecord { ownerId: number; upgrades: UpgradeLevel; mortgaged: boolean }`.
  - `GameState` gains `ownership: Readonly<Record<number, PropertyRecord>>` (keyed by ring index), `phase: "playing" | "victory"`, `winnerId: number | null`, and `events: readonly GameEvent[]` (fresh per transition).
  - `Player` gains `bankrupt: boolean`.
  - `GameEvent` discriminated union: `bought | passed | rent-paid | upgrade-built | upgrade-sold | mortgaged | unmortgaged | bankrupt | victory` — the single log source for the store.
  - `PropertySpace.rent` widens to 4 tiers `[base, 5×, 15×, 25×]` (Starbase multiplier 25 is a documented default); `board.ts` seeds updated accordingly.
- New `src/lib/engine/economy.ts` (canonical math — never duplicated in UI):
  - `computeRent(space, ownership)`: `base × tierMult × (ownsColorPair ? 2 : 1)`; mortgaged → 0; Galaxy: `25 × 2^(galaxiesOwned − 1)` → 25/50/100/200.
  - `upgradeCost(property)` = 50% of price (rounded up to nearest 10); sell-back = 50% of what was paid; `mortgageValue` = 50% of price.
  - `canBuildStarbase(ownership, space)` = owns both pair members.
- `game.ts` new pure transitions: `buyProperty`, `passProperty`, `payRent`, `buildUpgrade`, `sellUpgrade`, `mortgageProperty`, `unmortgageProperty`, `liquidate` (bankrupt: credits→creditor or bank if none, properties released/transferred, `bankrupt=true`), `endTurn` skips bankrupt players and flips `phase` to `"victory"` when ≤1 solvent player. Fuel auto-pay at trapped turn 3 routes through bankruptcy if credits < FUEL_COST (replaces M1's clamp-to-0).

## Pending-decision protocol (engine ↔ view)
Engine stays synchronous; the view asks `pendingPrompt(state): BuyPrompt | UpgradePrompt | LiquidationPrompt | null` (derived from landing space + ownership + affordability). Store applies the player's choice via the transition fns. **Trap:** after a rent payment the payer may enter liquidation without rolling — prompt must be evaluated post-rent, not only post-roll.

## Files
- Modify: `engine/types.ts`, `engine/board.ts`, `engine/game.ts`, `stores/game.svelte.ts` (prompt state, event→log lines, raise LOG_LIMIT to ~100), `components/board/Tile.svelte` (ownership border/badge via `palette.ts`, outpost pips / Starbase icon), `hud/Hud.svelte` (credits/bankrupt display).
- Create: `engine/economy.ts` + `economy.test.ts`; `hud/ActionDialog.svelte` (shared bits-ui Dialog wrapper: overlay fade + panel scale/fly on enter, symmetric exit; `prefers-reduced-motion` → 0ms); `hud/BuyDialog.svelte`, `hud/UpgradeDialog.svelte`, `hud/LiquidationDialog.svelte`, `hud/VictoryModal.svelte`, `hud/ActivityLog.svelte` (ScrollArea, newest-last + autoscroll, `aria-live="polite"`); `tests/e2e/economy.spec.ts`.

## Invariants & Edge Cases
- M1 QA-1/QA-2 guards must not regress (dice clamp padding; mobile tile labels — new tile badges must not re-add letter-spacing or overflow).
- Never `pageerror`/`console.error` in E2E; no `Math.random` monkey-patching — reuse `?dice=` seam (extend face list as needed).
- Bankruptcy with no creditor (e.g., fuel): credits→bank, properties released unowned. Mortgaged properties transfer to creditor still mortgaged (no M2 redemption interest — documented default).
- Eliminated players are skipped in turn order; Victory check runs after every bankruptcy and before any new turn.
- Engine purity gate: zero Svelte/DOM imports in `src/lib/engine/` (enforced by architecture check).

## Verification Plan
- **Unit (`economy.test.ts`, extended `game.test.ts`):** rent tiers; pair 2× doubling; Galaxy 25/50/100/200; max-3-outpost cap + Starbase pair-gating; sell/mortgage at 50%; rent transfer amounts; bankruptcy transfer/release + skip; victory at last solvent player; fuel-driven bankruptcy.
- **E2E (`economy.spec.ts`, both viewports):** dice-seam → land unowned → Buy dialog transitions → buy → ownership badge visible; land owned → rent log line + credit deltas; upgrade dialog builds and icon appears; scripted bankruptcy → player skipped → Victory modal; reduced-motion emulation → dialogs appear instantly (assert visible settled state, never mid-animation).
- **Final:** bare `npm run verify`; one screenshot inspection pass (desktop/tablet/mobile) via readonly subagent against DESIGN-BRIEF; then commit.
