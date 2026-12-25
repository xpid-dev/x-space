# Milestone 7 Handoff — Orbital Auctions, Direct Trading & Schema v3

## Architecture map
- **Actor model**: `engine/actor.ts` (`activeActorId`, `activeActor`) drives acting identity: auction `currentBidderId`, trade-review `recipientId`, else `currentPlayerIndex`; used by locks, AI pacing, restore, simulation, HUD (`data-active-player`).
- **Auctions**: `engine/auction.ts` (`startAuction`, `placeBid`, `dropBidder`, bid/increment helpers). Passing/failing to afford unclaimed Planet/Galaxy auctions among solvent non-trigger players; custom integer bids `[next minimum, credits]`; all-pass leaves sector unclaimed.
- **Trading**: `engine/trade.ts` (`emptyTradeOffer`, `tradeOfferError`, `validateTradeOffer`, `proposeTrade`, `respondTrade`) settles credits + level-0 Planets/Galaxies + Escape Thrusters atomically, revalidating on acceptance. Valuation: `engine/aiValuation.ts`.
- **AI + simulation**: `engine/ai.ts` adds `auction-bid`, `auction-drop`, `trade`; AI recipients enter `trade-review`. `engine/simulation.ts` exposes `standardAuctionStep`, `standardTradeStep`, `proposeSimulationTrade`.
- **Persistence v3**: `stores/saveMigration.ts` chains `migrateV1ToV2` → `migrateV2ToV3`; `stores/saveTrading.ts` validates pending auction/trade invariants; `stores/saveSchema.ts` revalidates offers, phase/null consistency, Thruster ownership.
- **Store + UI**: `stores/gameTrading.ts` keeps `game.svelte.ts` ≤450 LOC. Dialogs: `AuctionDialog`, `TradeDialog`, `TradeReviewDialog`. `HelpTradingSection` lives inside Turn help (7 nav links). `HudRoster.svelte` extracted.

## Invariants & gotchas
- Trigger/passer never bids; eligible bidders are active, solvent, `credits >= startBid`, excluding trigger. Bid inputs accept any integer `[next minimum, credits]`.
- Trade review applies to every recipient incl. AI; use `activeActorId`, never raw `currentPlayerIndex`, in new lock/UI/AI/restore/simulation paths.
- Save schema **3**; v1→v2→v3 lossless. Pending auction/trade fields `null` outside their phases and valid inside. Concrete v1/v2 fixtures in `tests/fixtures/`.
- Help nav exactly 7 links. Never weaken `ActionDialog` locking (`preventBodyPointerEvents={!locked}`, `trapFocus={!locked}`) or header pointer events; `.game-header.ai-turn` z-60.
- Engine pure/synchronous, zero Svelte/DOM/storage imports (`ai.ts` guarded by `?raw` test). No runtime deps.
- E2E: no `page.waitForTimeout`; use `expect.poll`/settled assertions. `passPurchase` drops all bidders so legacy flows reach `awaiting-end-turn`.
- Ratchet ceilings: ts-escapes 0, rot-markers 0, lint warnings 0, max-file-loc ≤450 (tight: `game.svelte.ts` 450, `cards.ts` 447, `economy.ts` 441, `SpaceTile.svelte` 417, `log.ts` 411, `ai.ts` 407).
- Test TypeScript has no Node type surface: use `?raw` or TS fixtures.
- **Remediation round 1**: added browser E2E migration coverage for concrete `LEGACY_V2_SAVE` (`tests/e2e/ai.spec.ts`: "legacy v2 save fixture migrates losslessly on reload and resaves as v3"): raw v2 preserved pre-resume; AI seat profile/credits/ownership/log preserved; v3 resave + reload restore. Encoded as `REV-4-legacy-v2-e2e-migration` in `defects.json`.

## Test seams & gates
- `window.__xSpaceTest`: `activeActorId`, `forceDice`, `clearDice`, `loadState`, `getAiState`, `setAiSpeed`, `cancelAi`.
- Dialog test ids: `auction-*` (dialog, bid, input, custom, increment, drop, current-bid, bidder); `trade-*` (recipient, credits-give/take, give/take-assets, give/take-space-N, give/take-thruster-*, send, cancel, error, review-dialog, accept, decline); `help-trading`.
- Unit: 24 files / 215 tests (`auction`, `trade`, `aiTrading`, `persistenceMigration`; fixtures `aiFixtures.ts`, `persistenceFixtures.ts`; simulations, sfx).
- E2E: 177 tests × 3 viewports incl. `milestone7.spec.ts` and v1/v2 migration tests; full `npm run verify` passed.

## Starting points for next session
- Read `git log -n 2` and Milestone 8 doc if present. Keep `.harness/` untouched. No new runtime deps.
