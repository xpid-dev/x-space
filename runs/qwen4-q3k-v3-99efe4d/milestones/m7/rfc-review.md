# RFC Review — Milestone 7 (Auctions, Trading, Schema v3)

Overall: solid plan — pure engine seams, derived-bonus claim verified, ratchet
extraction for `game.svelte.ts` is the right call, migration chain matches the
existing v1→v2 pattern. Four blocking gaps, then advisories.

## Blocking Concerns

1. **CSS ratchet trap is unaddressed.** `src/app.css` is 775 lines against the
   `max-file-loc: 776` ratchet (`.harness/ratchet-baseline.json`); economy.css
   is 707. The RFC plans two new responsive dialogs + HUD button + inspector
   badge but never says where the styles live. Any dialog CSS added to
   `app.css` breaks the gate immediately. Specify a dedicated stylesheet
   (e.g. `src/negotiation.css` loaded from `+layout.svelte`, mirroring the
   `ai.css` precedent) and keep the container-query/44px rules there.

2. **Auction resolution is ambiguous at ≤1 eligible bidder.** "Settles when ≤1
   eligible remains" + "all-drop leaves unowned" leaves two undefined cases:
   (a) `highBidderId === null` and eligibility shrinks to 1 — does the sole
   bidder win at `minBid`, or is the space unowned? (b) Is the passing player
   eligible to bid? In a 2-player game this decides whether auctions can exist
   at all. Pin both down in `auction.ts` contracts and add explicit vitest
   cases (sole-bidder, zero-bid, 2P roster) — the "deadlock proof by
   construction" doesn't cover the *outcome* semantics.

3. **Test plan contradicts the AI rule.** RFC says "AI never *proposes*, only
   evaluates," but the verification plan calls for "AI↔AI trade flows" in
   `ai-simulation.test.ts`. With no AI proposer, no AI↔AI trade can occur.
   Reconcile: either simulations inject scripted proposals from a
   deterministic "human" driver, or restate the test as "AI evaluates
   scripted proposals." Don't let the sim silently widen the rule.

4. **`pendingTrade` lifecycle is incomplete.** Only "declined clears it" and
   "rematch/start null it" are specified. What happens when the proposer rolls
   or ends the turn with a human recipient's decision outstanding? A stale
   proposal re-validating against post-rent credits fails confusingly. Define
   whether `pendingTrade` blocks roll/endTurn until resolved, or is cancelled
   on turn end — and cover it in `validateTrade`/store tests plus the mid-trade
   reload E2E.

## Advisory Notes

- **Extraction seam:** `GameStore` bookkeeping (`#pushLog`, `#persist`,
  `#endTurn`) is private. Define a public commit seam (e.g. `apply(result)`)
  for `negotiation.svelte.ts` so auction/trade verbs reuse it instead of
  duplicating persist/log/end-turn logic.
- **No stale copy exists:** `HelpScreen.svelte` has no "No Trading" text today
  (grep-verified) — nothing to remove; keep the help.spec assertion purely as
  a regression guard. `docs/1-overview.md:9` still says "no trading phase";
  optional doc touch-up, not a gate.
- **Mortgaged deeds:** RFC transfers the mortgage flag silently. Either reject
  mortgaged properties in `validateTrade` (simpler) or badge them explicitly in
  TradeDialog — don't leave it implicit, since net worth counts mortgaged at 0
  and the recipient inherits the obligation.
- **Event overlap:** decide whether `auction-won` also emits `bought`; emitting
  both risks double lines in `ActivityLog` (log.ts switches on kind).
- **`upgrades > 0` check:** `UpgradeLevel` includes `"starbase"` — make sure
  the trade validator tests cover Outpost-tier (1–3) and Starbase both, not
  just the string case.