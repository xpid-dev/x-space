# Handoff — Milestone 7 (Orbital Auctions & Direct Asset Trading, save v3)

## Architecture
- **Engine (pure):** `engine/auction.ts` (open/bid/drop, pointer clockwise after passer, passer eligible, win requires an actual bid, close at ≤1 eligible); the `auction-opened` event now carries `listPrice` (defect `auction-log-list-price-drift`). `engine/trade.ts` (validateTrade/executeTrade atomic + declineTrade/withdrawTrade). `engine/ai.ts` adds `auction-bid`/`auction-drop`/`trade-response`, `aiActorId`, `evaluateTrade` (AI evaluates, never proposes). Auction ceiling = min(world value + pair/galaxy bonus, credits − reserve).
- **Stores:** negotiation verbs in `stores/negotiation.svelte.ts` (openAuctionFor/auctionBid/auctionDrop/proposeTrade/resolveTrade/withdrawTradeOffer + `tradeForm` view state) via `game.commit`/`playSfx` seams — `game.svelte.ts` stays at 776 LOC. `canRoll/canEnd/canTrade` gate on `auction === null && pendingTrade === null`. `log.ts` is pure event→string (no DOM).
- **Persistence:** save v3 (`x-space/save/v3`); v1→v3 and v2→v3 chained migrations, legacy keys cleared on every path; `auction`/`pendingTrade` ride the envelope (mid-dialog reloads resume).
- **View:** `AuctionDialog.svelte` + `TradeDialog.svelte` in `GameDialogs.svelte`; HUD Trade button (`game.canTrade`, hidden while AI flies); styles in `src/negotiation.css` (app.css at ratchet). SFX: bid/gavel/trade/deny.

## Invariants & gotchas
- Pass on unowned planet/galaxy ⇒ auction (passer eligible — 2P auctions exist); zero bids ⇒ unowned, never a minBid sale. `pendingTrade` blocks roll/end-turn; decline/withdraw/failed-accept all clear it.
- **`auction-opened` carries `listPrice`; `log.ts` renders it directly and never re-derives from `minBid`** (opening bid floors at AUCTION_MIN_INCREMENT=10, so `minBid*10` misreports Mercury 60 / Venus 80 as "list 100"). Pinned by `stores/log.test.ts`.
- AI-trade E2E flips a seat via `startMatch(page, dice, setup, aiSeat?)` — the `?setup=` seam is economy-only, so the controller is a UI click (`seat-ai-N` + `profile-N-conservative`). AI replies are paced (~900ms normal). Match only `[data-state="open"]` dialogs; no timers.
- Board: Mars 5 (100→open 10), Phobos 6, Earth 0, Ceres 8, Vesta 9, Black Hole 14; Mercury 1 (60), Venus 2 (80). Reserves: cons buy 200/pair 80; aggr buy 60/pair 120. Thruster value = fuel 50.
- `TradeProposal.thrusters` (NOT `thrust`); `PropertyRecord.upgrades` is a literal union — annotate object literals `: GameState`. Rebuild before E2E (stale preview manifest); restart `vite preview` if reused.

## Tests & verification
- vitest 295 (19 files): log 2 (auction-opened list price), auction 16, trade 11, ai 35, sim 7 (telemetry proves auction+trade paths run), persistence 31, negotiation store 10. Playwright negotiation 18 (9 × 2 projects — incl. 2 AI Pilot trade tests: accept + decline, desktop & mobile).
- Ratchet: game.svelte.ts 776 ≤ 776, ts-escapes 0, rot-markers 0, lint-warnings 0. defects.json now 15 classes (+`auction-log-list-price-drift`, +`trade-with-ai-e2e-gap`).

## Next session
- M7 remediation round 1 complete: REV-1 (Human→AI trade browser E2E, desktop+mobile) and REV-2 (auction-opened log list price) fixed + pinned. Optional polish remains: auction custom-bid presets, trade offer history, AI "evaluating" micro-animation, spectator auction camera.