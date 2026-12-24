# RFC — Milestone 7: Orbital Auctions, Asset Trading & Schema v3

## Goal & Non-Goals
**Goal:** (1) Auction on pass/unaffordable unclaimed Planet/Galaxy with deterministic AI bidding; (2) Human↔Human / Human↔AI trading (credits + un-upgraded planets/galaxies + Escape Thrusters), atomic ownership/bonus/net-worth updates; (3) v3 save with lossless v1→v3 and v2→v3 migrations; (4) SFX + Help copy matching reversed rules; (5) vitest unit/sim + Playwright E2E (desktop & mobile).
**Non-goals:** No board/graphics/motion rework, no new dependencies, no change to rent/pressure/takeover/Black Hole formulas, no server.

## Key Types & Contracts (engine, pure)
- `types.ts`: add `AuctionState { spaceIndex, highBid, highBidderId|null, eligible: number[], pointer, increment, minBid }` and `TradeProposal { proposerId, recipientId, creditsA, creditsB, spaceIndices, thrusters }`. Extend `GameState` with `auction: AuctionState | null` and `pendingTrade: TradeProposal | null` (keeps one persisted unit; both default `null` in v1/v2). New `GameEvent`s: `auction-won`, `auction-closed-unowned`, `trade-executed` (+ reuse `bought`-style fields).
- New `engine/auction.ts`: `openAuction(state, spaceIndex)`, `placeBid(state, amount)`, `dropBidder(state, playerId)`, `auctionResolution` — settles when ≤1 eligible bidder remains. Bidder pool = solvent, non-bankrupt players; skip anyone whose credits < `minBid`. **Deadlock proof by construction:** bids strictly increase and cap at bidder credits; drops irreversibly shrink `eligible` ⇒ finite termination; no rng (turn order is the tie-break).
- New `engine/trade.ts`: `validateTrade(state, proposal)` (rejects: self-trade, bankrupt/insufficient credits, `upgrades > 0` or Starbase properties, thruster count > `keptCards`, unknown indices) and `executeTrade(state, proposal): TransitionResult` — single atomic map-rebuild of ownership + credits + keptCards. System Bonus / net worth are **derived from `ownership`**, so the swap recalculates them for free; mortgaged flag transfers with the deed.
- `turn.ts`: `deriveLandingPrompt` unchanged; trigger lives in the store's `pass()` / unaffordable-buy path → calls `openAuction` instead of leaving the space unowned.
- `ai.ts`: extend `AiDecision` with `{ kind:"bid"|"drop" }` (auction) and `{ kind:"trade-response", accept }`; add pure `evaluateTrade(state, proposal, profile): boolean` — reserves + pair/galaxy synergy from existing `RESERVES`/`BONUS`; AI never bids above its credits; `AiOptions` gains `auction`/`pendingTrade`.

## Files to Create / Modify
- Engine: `types.ts`, `auction.ts` (new), `trade.ts` (new), `ai.ts`, `turn.ts` (minor).
- Stores: **`game.svelte.ts` is 753 ≤ 776 ratchet — extract auction/trade verbs into a new `stores/negotiation.svelte.ts`** (operates on `game` state) so the ceiling holds; `ai.svelte.ts` (pace bid/drop/trade-response, same stall guard), `persistence.ts` (SAVE_VERSION=3, `x-space/save/v3`; chain v1→v2→v3 and v2→v3; validate new `GameState` fields; remove v1/v2 legacy keys on every path), `log.ts` (auction/trade log lines).
- Components: `hud/AuctionDialog.svelte`, `hud/TradeDialog.svelte` (proposer + recipient views, mounted in `GameDialogs.svelte`), `hud/Hud.svelte` ("Trade Offer" button on own solvent turn, disabled when `activeIsAi`), `hud/PropertyInspector.svelte` (tradable badge), `help/HelpScreen.svelte` (auction/trade sections rendered from engine constants).
- Audio: `sfx.ts` recipes `bid`, `auction-win`, `trade-accept`, `trade-decline` (respect Mute).
- Tests: `engine/auction.test.ts`, `engine/trade.test.ts`, extend `ai.test.ts`, `ai-simulation.test.ts` (Human-passes→auction and AI↔AI trade flows, mixed rosters), `persistence.test.ts` (v1/v2 fixtures → v3), E2E `auction.spec.ts`, `trade.spec.ts`, extend `persistence.spec.ts` (mid-auction/mid-trade reload), `help.spec.ts` (assert "No Trading" never renders).

## Invariants & Edge Cases
- **No regression to defects.json classes:** match only `[data-state="open"]` dialogs; no `waitForTimeout`; keep `normalizeShips`/`normalizeSeatConfig` behavior; Help copy stays engine-derived; don't touch tile/banner CSS (container-query lesson applies to new dialog layouts — no unbreakable words in `1fr` tracks; ≥44px touch targets at 390×844).
- Auction while a debt/prompt is pending or after bankruptcy ⇒ illegal, engine rejects; auction never triggers on owned/card/corner spaces; all-drop leaves space unowned and turn proceeds via normal `endTurn`.
- Trading is pre-roll, human-active-player only; AI never *proposes*, only evaluates; declined offers clear `pendingTrade`; rematch/start bump `generation` and null out `auction`/`pendingTrade`.
- Persistence: corrupt v3 falls back to legacy chain then Setup; v3 envelope validates auction/trade fields structurally; mid-auction reload restores bid table exactly.
- Ratchet: `game.svelte.ts` stays ≤776 (extract first), ts-escapes 0, lint-warnings 0.

## Verification Plan
- Vitest: auction win/all-pass/skip-insolvent/bid-cap; trade validation matrix + atomic ownership/bonus/net-worth; AI bid bounds & trade valuation both profiles; simulation ≥ several matches of 2P/4P mixed rosters asserting zero negative balances, no stuck `auction`/`pendingTrade`, round cap reached; migration fixtures v1→v3 and v2→v3 byte-level losslessness (players, ownership, decks, log, startOptions).
- Playwright (desktop + mobile projects): auction open→bid→AI win pays bid & logs; all-drop leaves unowned; trade H↔H accept/decline; trade with AI Pilot (accept and reject paths); mid-auction and mid-trade reload resumes; Help screen has no "No Trading" and documents auctions/trades.
- Gate: `npm run verify` bare once pre-commit; screenshot review desktop/tablet/mobile via readonly subagent.
