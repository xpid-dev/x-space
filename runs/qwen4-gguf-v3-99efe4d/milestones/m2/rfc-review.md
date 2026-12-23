# RFC Review — Milestone 2: Core Economy & Upgrades

Reviewed `.harness/rfc.md` against `docs/3-milestone-economy.md`, M1 code (`game.ts`, `board.ts`, `types.ts`, `game.svelte.ts`, `board.test.ts`, `game.test.ts`, `tests/e2e/support.ts`), and `harness-policy.json`. The overall architecture (pure `economy.ts`, store-derived `LandingDecision`, shared dialog motion) is sound. Issues below must be resolved.

## Blocking Concerns

1. **Galaxy purchase price is undefined.** The spec requires a Buy/Pass prompt for unowned Planets/Moons **and Galaxies** (§1), but `GalaxySpace` in `types.ts` carries no `price`, `board.ts` defines none, and no doc states galaxy prices. The RFC declares `board.ts` "frozen" and never says where the price comes from. Decide explicitly (e.g., an `ECONOMY` constants map in `economy.ts` keyed by galaxy index, leaving `board.ts` untouched) and add unit tests. Also clarify: landing on an *owned* Galaxy yields `kind: "none"` (no upgrades on galaxies) — say so in the contract.

2. **E2E cannot force bankruptcy.** `test-seam.ts` exposes only `setDice`/`getState`; the RFC's verification plan promises "forced bankruptcy → victory modal" E2E but no seam extension. Plan a view-layer seam (e.g., `setCredits` or a dev-only engine action) in the RFC, keeping it deterministic per the harness test policy (no sleeps/timers).

3. **Fuel/auto-pay already allows negative credits, and the RFC only gestures at it.** `payFuelAndRelease` (`game.ts`) subtracts 100 unconditionally, and auto-pay on the 3rd trapped turn does the same — the RFC's "credits floor: negative only via liquidation flow" rule requires changing these paths, but no M1 test pins negative balances, so the change is safe *only if* the RFC specifies it. Also, fuel debt has **no creditor**, yet `liquidation: { creditorId, owed }` mandates one — model the bank case (nullable/`"bank"` creditor) explicitly.

4. **Fuel payment vs. new phase machine is underspecified.** `payFuel()` has no phase guard (works in `awaitingRoll` and, per handoff, while trapped). With the new `"resolving"` phase and a possible open Liquidation dialog, define: can `payFuel` fire mid-liquidation? Can auto-pay trigger liquidation mid-turn, and what happens to the pending landing decision then?

5. **Store re-derivation can re-prompt after Pass.** `resolveLanding(state)` is pure; after Pass the state is unchanged, so the derived decision is still `{ kind: "buy" }`. The RFC lists `dismissUpgrade` but no buy-pass resolution tracking. Specify the view-layer "decision resolved this landing" token (and make sure a re-render after buy/rent application can't re-open a dialog).

## Advisory Notes

- **Pair-bonus / Starbase vs. mortgaged siblings:** specify whether a mortgaged property still counts toward the full-pair 2× rent bonus and the Starbase unlock (classic Monopoly: yes). Same for building on a property whose sibling is mortgaged, and selling upgrades on mortgaged property.
- **Starbase cost semantics:** "Starbase = full price, replaces tier-3 slot" — state whether the 3 outpost costs are sunk or refunded, and what `sellUpgrade` returns for a Starbase (50% of full price only, presumably).
- **Bankruptcy release direction:** the RFC (and spec) release properties to *unowned*, not transferred to the creditor. That matches the spec, but note the creditor gets no mortgaged-property inheritance — worth an explicit engine test.
- **`confirm-rent-button` testid** is listed in the E2E plan, but rent is described as auto-applied; drop it or document when a confirm step exists.
- **File-size ratchet:** `game.svelte.ts` will grow with 7+ new actions and dialog derivation; `max-file-loc` softFloor is 450. Consider extracting landing-derivation/dialog state into a separate store module early.
- The Liquidation dialog loop needs a stated exit condition: stays open until `owed` fully paid or `declareBankruptcy`; partial sell/mortgage proceeds must reduce `owed` incrementally.
