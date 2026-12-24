# RFC Review — Milestone 2: Core Economy & Upgrades

Overall the RFC is well-scoped and respects the M1 architecture (pure engine,
runes store, dice seam). The pending-prompt protocol and the post-rent liquidation
trap are correctly identified. Four issues must be addressed before/during build.

## Blocking Concerns

1. **Rent-tier curve doesn't cover 3 Outposts (spec §3).** `UpgradeLevel = 0|1|2|3|"starbase"`
   is 5 states, but `rent` widens to only 4 tiers `[base, 5×, 15×, 25×]` and the RFC assigns
   `25×` to Starbase. There is no distinct rent tier for `upgrades === 3`, so a 3-Outpost
   property is either unmapped or collides with Starbase rent — making Starbase a no-op
   upgrade. Define the full curve (base + 3 Outposts + Starbase = 5 values, or document
   that Starbase replaces the 3rd Outpost) and seed `board.ts` accordingly.

2. **Fuel-bankruptcy change contradicts the "M1 tests stay green" claim.** The RFC routes
   trapped-turn-3 fuel auto-pay through bankruptcy "replaces M1's clamp-to-0", but
   `src/lib/engine/game.test.ts:230` ("clamps auto-pay at zero credits (no bankruptcy in
   Milestone 1)") asserts `credits === 0` and no bankruptcy. That test *must* be rewritten,
   so the Non-Goals line "all 36 unit + 20 E2E tests stay green" is false as written.
   Explicitly list that test as an intended update and qualify the claim.

3. **Bankruptcy property disposition diverges from the spec.** Spec §4 says "release
   properties back to unowned"; the RFC instead transfers mortgaged properties to the
   creditor "still mortgaged." Pick one and be consistent. If following Monopoly convention
   (transfer to creditor), call out the deviation from the spec text so the Builder doesn't
   implement both. Also specify whether the creditor inherits the mortgage debt.

4. **E2E bankruptcy/Victory script has no state-injection seam.** The only test seam is
   `?dice=` (movement). The planned "scripted bankruptcy → player skipped → Victory modal"
   E2E requires a poor player landing on an opponent's owned property, which dice alone
   cannot reliably force. Add a dev/test seam for credits/ownership (or a `?setup=` param),
   or the deliverable is untestable as planned.

## Advisory Notes

- **Galaxy rent hardcodes `25`.** Use `space.baseRent` (all galaxies seed 25) instead of a
  literal, and clarify `galaxiesOwned` in `computeRent` is the *owner's* count, not the payer's.
- **`events` on `GameState` is a persistence trap for M4.** "Fresh per transition" events
  embedded in state will be persisted to localStorage stale. Prefer returning events as a
  transition result the store accumulates, keeping `GameState` clean.
- **Victory timing.** The RFC flips `phase` in `endTurn` but also "after every bankruptcy."
  Make Victory trigger immediately on a rent-driven bankruptcy so the modal isn't a beat late.
- **Upgrade prompt gating.** Skip the Upgrade prompt when no upgrade is possible (already
  Starbase / 3 Outposts) and never offer upgrades on Galaxy spaces (no color pair).
- **`upgradeCost` "rounded up to nearest 10" is a no-op** for current prices (all multiples
  of 20) and creates a sell-back asymmetry (sell-back = 50% of paid ≠ half of price). Simplify.
- **Unspecified edges:** building on a mortgaged property, and whether upgrades sell one-at-a-time
  or all-at-once during liquidation. Decide and document.
- Update the `types.ts` "intentionally no `phase` field" comment when adding `phase`.