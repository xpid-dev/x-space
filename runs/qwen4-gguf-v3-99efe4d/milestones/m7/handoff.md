# M7 Handoff — Space Monopoly

## Architecture (M7)
- Engine (PURE — rule `engine-purity`): `auction.ts` (open/bid/drop/settle; `minNextBid`, `AUCTION_MIN_INCREMENT=10`, opening bid = max(min, list×fraction)) + `trade.ts` (`proposeTrade`/`executeTrade`/`evaluateTradeFor`/`tradeableHoldings`). Gavel on `GameState.auction`; offers on the save ENVELOPE (`pendingTrade`), NOT GameState — one at a time, non-blocking, re-validated at accept.
- `ai.ts`: `chooseAuctionAction` (ceiling = min(valuation, credits−reserve); opens at startBid, counters at ceiling, final call at the min), `chooseTradeResponse` (accept iff ≥ `AI_TRADE_THRESHOLDS[profile]`), `findPairBuyout` (≤1.5× list, memoized). `chooseAiAction` lets an OPEN AUCTION's actor (any seat) decide, then answers pending trades before the landing decision.
- Stores: `negotiation.svelte.ts` `createNegotiation` factory (bid/drop/propose/respond/withdraw/void + SFX; `game.svelte.ts` delegates — no cycle; `tradeDialog` `null|"compose"|"review"` view state reset at three lifecycle sites). `save-keys.ts` (ZERO imports — E2E imports keys from here): `SAVE_KEY="x-space.save.v3"` + `LEGACY_SAVE_KEY_V2/V1`; persistence migrates v1/v2→v3 losslessly, prunes legacy at boot.
- View: `AuctionDialog` + `TradeDialog` (compose/review) in `GameDialogs`; HUD header `trade-button` (arrows icon, `data-inbox` badge) sits in the FIXED-height header (NOT the dock), so it never bloats the phone-portrait board. m7.css truncates `.hud-title-text` + `Turn N` single-line under `pointer:coarse`; app.css frozen at 815.

## Invariants & gotchas
- **Auction termination**: Bid (≥`minNextBid`, cash-gated) or Drop; roster rotates `turnPlayerId`. One bidder left ⇒ FINAL CALL (bid the min to win, or drop ⇒ unclaimed). Bids are NOT logged/paid — only settlement charges the winner. `endTurn` isn't `assertPlayable`-guarded; store holds `phase==="resolving"` until the gavel falls.
- **Trade lifecycle**: non-blocking (proposer keeps playing); proposer may withdraw; auto-void ONLY on elimination/match end — a VALID offer is never voided. Mortgaged/upgraded holdings NOT tradeable (closes the debt-dodge hole). `withCredits` is a DELTA.
- **AI answers a trade on ITS OWN turn** (`aiBeatActor` = auction-actor or active pilot) — a Human→AI offer resolves when the AI's turn begins.
- **Dialog action Buttons must carry `sm-action`** (m2.css: min-height 44px, all viewports) — trade target chips once missed it (dead m7.css coarse selector → 32px chips, QA round 1). Dialog-geometry tests must wait for `sm-panel-in` (260ms, scale 0.94→1) to settle: opacity==="1" + all `getAnimations()` finished — mid-entrance reads under-report (44px→42.3px).
- M6 carryovers: `aiActive` lock is UI-only; single-timer controller; ratchet ts-escapes 0 / rot-markers 0 / max-file-loc 815 / lint-warnings 0; `npm run verify` BARE (never piped); `npm run format` before committing; 44px touch floor under `pointer:coarse`.

## Verification seams
- `window.__spaceMonopoly`: + `getAuction()`, `getTrade()`. Helpers (tests/e2e/support.ts): `dropAuctionToUnclaimed`, `waitForSaveSlot(page, "auction"|"pendingTrade")` (polls the SETTLED save — never races autosave), `setOwner(i, ownerId)`.
- Gates: **392 unit tests / 14 files**, **142 E2E** (4 desktop skips = touch-floor). Playwright specs CANNOT resolve `$lib` — import save keys relatively from `src/lib/stores/save-keys.ts`.

## Starting points
- `tests/e2e/auctions.spec.ts` + `trades.spec.ts` = M7 suites; `responsive-layout.spec.ts` = layout/touch-floor regressions (the "trade target chips" test waits for panel settle — copy that wait for new dialog measurements). `defects.json` = 9 permanent checks (M7: trade-header touch-floor, 390px header containment, setup-CTA, trade-target-chip).
- `engine/simulation.ts` `runAuctionHeadless`/`SimTradeSession` = headless Human-vs-AI auction/trade balance sims (15-seed spread, zero negative balances / open auctions at end). HelpDialog covers auctions + trading.