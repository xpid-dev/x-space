/**
 * Space Monopoly — engine entry point (docs/2-milestone-poc.md §3, docs/3-milestone-economy.md).
 *
 * Barrel over the pure engine modules so consumers (store, tests, Setup screen) keep one
 * import surface:
 *  - ./state.ts    fleet roster, dice, match init, log/clone helpers.
 *  - ./movement.ts roll → flight → landing specials → landing economy; turn advance.
 *  - ./actions.ts  Milestone 2 decision actions (buy/decline/build/sell/mortgage/pay/bankrupt).
 *  - ./economy.ts  pure rent/bonus/build/liquidation math (no state).
 *  - ./auction.ts  M7 Orbital Auctions (open/bid/drop; deadlock-free by construction).
 *  - ./trading.ts  M7 Direct Asset Trading (validate/open/execute/close).
 *  - ./ai.ts       M6 AI Pilot decisions + M7 auction bidding & trade valuation.
 *
 * Zero Svelte/DOM/timers: every transition is synchronous, immutable, and driven by an
 * injected `Rng` so unit tests and E2E seeds are fully deterministic. The view layer
 * (src/lib/motion/choreography.svelte.ts) animates toward the already-settled state
 * returned as `TurnResult.events`. All actions throw outside their phase and are rejected
 * once `winnerId` is set (the match freezes).
 */

export {
	acceptTakeover,
	buildUpgrade,
	buyProperty,
	declareBankruptcy,
	declinePrompt,
	declineTakeover,
	mortgageProperty,
	payDebt,
	resolveCard,
	sellUpgrade,
} from "./actions";
export {
	decideAiAction,
	decideAiAuction,
	evaluateTrade,
	planLiquidation,
} from "./ai";
export {
	auctionBid,
	auctionDrop,
	auctionStartingBid,
	canAuctionBid,
	minNextBid,
	openAuction,
	solventPlayerIds,
} from "./auction";
export { ANOMALY_CARDS, cardDef, SUBSPACE_CARDS } from "./cards";
export { computeNetWorth } from "./economy";
export { endTurn, rollDiceAndMove } from "./movement";
export { createGame, FLEET_SEATS, NO_MODIFIERS, rollDice } from "./state";
export {
	closeTrade,
	countThrusters,
	describeTradeRejection,
	executeTrade,
	isValidTrade,
	openTrade,
} from "./trading";
