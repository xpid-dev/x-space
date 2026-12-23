# RFC Review — Milestone 7 (Skeptical, read-only)

Verified against `src/lib/engine/*`, `src/lib/stores/persistence.ts`, `tests/e2e/support.ts`,
`harness-policy.json`, `.harness/ratchet-baseline.json`, and `docs/8-milestone-trading-auctions.md`.
The core design is sound: pure `auction`/`trade` modules, drop-shrinks-set termination, derived
(System-Bonus = `ownsFullPair` at `economy.ts:205`, galaxy rent scales off `owners`, `netWorth`
derived — no stored flags, confirmed), and the mortgaged-trade exclusion correctly closes the
debt-dodge hole. Three blocking gaps:

## Blocking Concerns

1. **E2E save-key blast radius is missing from the file list.** `tests/e2e/support.ts:145`
   hardcodes `localStorage.getItem("x-space.save.v2")` in `waitForAutosave`;
   `tests/e2e/persistence.spec.ts` and `tests/e2e/ai-opponents.spec.ts` also reference the v1/v2
   keys directly. None appear in the RFC's Modify list, yet the `SAVE_KEY` bump to
   `x-space.save.v3` will break or silently hang the existing 116 E2E tests. Add these three files
   to the plan, and export the key(s) from `persistence.ts` so tests import instead of hardcoding.

2. **Stale `pendingTrade` must be re-validated at execution.** `pendingTrade` lives in the
   envelope, survives turns and reloads, and the world drifts while it waits (proposer upgrades or
   mortgages, recipient is eliminated, liquidation opens, winner is decided). The RFC defines
   `validateTradeOffer` but never says the accept/execute path re-runs it against *current* state.
   Without that, invalid trades execute or dead offers wedge the UI. Make "accept ⇒ re-validate
   against live state; on failure clear `pendingTrade` and log the decline" an explicit invariant.

3. **Hotseat `pendingTrade` lifecycle is under-specified (deadlock risk).** The RFC guards
   `endTurn`/`rollDiceAndMove` only while `auction !== null`, not while an offer is pending. In
   hotseat: can the proposer roll again or end their turn with an offer outstanding? Does the
   pending dialog block the *recipient's* own turn? Can the proposer withdraw? What happens to a
   pending offer at turn-limit or victory? The milestone demands zero deadlocks — spell out the
   rules (e.g., offers auto-withdraw when the proposer ends their turn; recipient answers via a
   non-blocking banner, never a turn-locking dialog).

## Advisory Notes

- **Auction roster is ambiguous.** The spec says "remaining solvent players"; the RFC never says
  whether the passer may bid or who is excluded when the auction opens. A `skip-insolvent` unit
  test implies mid-auction skipping — pick one deterministic rule (e.g., all solvent players
  including the passer; players with credits < `startBid` skipped at open) and test it.
- **Envelope asymmetry has a sim consequence.** `auction` lives inside `GameState` but
  `pendingTrade` in the envelope means headless `runAiMatch` cannot exercise trades through
  `chooseAiAction` alone — the sim needs an explicit propose/execute path. Fine, but state it;
  or consider moving both into `GameState` for symmetry.
- **`game.svelte.ts` has only 48 lines of headroom** (767 vs. the 815 ratchet ceiling) for both
  auction and trade dispatch. Budget carefully or pre-extract (e.g., a small `trade.svelte.ts`
  slice); a mid-build ratchet failure is a wasted verify cycle.
- Verified: `HelpDialog.svelte` contains no trade copy today, so "remove stale No Trading text"
  reduces to rewriting it additively plus `docs/1-overview.md:9` — the RFC's scope here is accurate.
- AI valuation should count galaxy-rent scaling (`economy.ts:196-200`: rent grows with total
  galaxies owned) in its "+synergy for galaxy completion" term, or bids/trades will be
  systematically undervalued for galaxy-heavy boards.

Otherwise solid — termination argument, migration chain (v1→v2-shape→v3 with strict re-validation,
matching the existing `migrateSaveV1toV2` pattern), and ratchet awareness are all credible.