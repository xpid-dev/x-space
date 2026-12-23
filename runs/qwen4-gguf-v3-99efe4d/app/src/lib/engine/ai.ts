/**
 * Pure AI decision engine (M6) — deterministic strategy for AI Pilots.
 *
 * Zero Svelte, zero DOM, zero localStorage: this module only imports the pure
 * engine (board/cards/economy/game/types). Every decision is a pure function
 * of (GameState, decision context) — no RNG is consumed here. Dice stay with
 * the engine's injected-RNG rolls (`rollDiceAndMove`), which is what makes a
 * full AI match reproducible from a single seed; the milestone's "injected
 * deterministic RNG" requirement is satisfied through that seam, so decisions
 * themselves never need randomness.
 *
 * The engine never mutates state and never duplicates game formulas: every
 * decision maps 1:1 onto an existing engine transition (`applyAiAction`), and
 * the view-layer turn controller dispatches the very same action union onto
 * the store's public actions.
 *
 * Profiles (table-driven, `AI_PROFILE_SPECS`):
 * - conservative — fat cash reserves, only seizes pair-completing planets,
 *   waits for doubles (or the 3rd-turn auto-pay) before burning fuel.
 * - aggressive   — thin reserves, buys almost anything affordable, seizes any
 *   affordable planet, and pays fuel the moment it can to stay in action.
 *
 * Milestone 7 additions (still pure, still deterministic, still zero RNG):
 * - ORBITAL AUCTIONS: `chooseAuctionAction` decides for whichever AI seat owns
 *   the gavel beat — it opens at the minimum, counters at its value ceiling
 *   once contested, and takes the final call at the minimum increment. The
 *   ceiling is `min(valuation, credits − profile reserve)`, so an AI never
 *   overbids its cash and never breaches its reserve appetite. Valuation is
 *   `assetValueFor` (trade.ts) — the SAME formula the trade verdicts use, so
 *   pair premiums and galaxy rent synergy can never diverge between the two
 *   markets.
 * - TRADES: `chooseTradeResponse` scores a pending offer for an AI recipient
 *   (profile thresholds below); `findPairBuyout` lets an AI proposer float a
 *   credits-for-pair-sibling buyout at most once per turn and at most once
 *   per recipient per match (the driver-owned `proposedTo` memo bounds the
 *   propose/decline cycle — simulations and spectator matches stay finite).
 */

import { auctionBid, auctionDrop, minNextBid, passToAuction } from "./auction";
import { BOARD } from "./board";
import { hasEscapeThrusters } from "./cards";
import {
	acceptTakeover,
	buildUpgrade,
	buyProperty,
	declareBankruptcy,
	type LandingDecision,
	mortgageProceeds,
	mortgageProperty,
	outpostCost,
	payRent,
	sellUpgrade,
	sellValue,
	skipUpgrade,
	starbaseCost,
	type UpgradeTier,
	upgradeLevel,
} from "./economy";
import {
	BLACK_HOLE_FUEL_COST,
	BLACK_HOLE_MAX_TURNS,
	endTurn,
	payFuelAndRelease,
	rollDiceAndMove,
} from "./game";
import {
	assetValueFor,
	evaluateTradeFor,
	executeTrade,
	logTradeDecline,
	proposeTradeOffer,
	TRADE_PAIR_PREMIUM,
	tradeRejectionText,
	validateTradeOffer,
} from "./trade";
import type {
	AiController,
	AiProfile,
	DrawnCard,
	GameState,
	Player,
	PropertySpace,
	TradeAssets,
	TradeOffer,
} from "./types";

export type { AiController, AiProfile };

/**
 * The action union every AI decision resolves to. Each variant maps 1:1 onto
 * a public store action (view controller) or an engine transition
 * (`applyAiAction`, headless simulations) — nothing else exists to dispatch.
 */
export type AiAction =
	| { readonly kind: "roll" }
	| { readonly kind: "dismissCard" }
	| { readonly kind: "buy"; readonly index: number }
	| { readonly kind: "pass"; readonly index: number }
	| { readonly kind: "build"; readonly index: number; readonly tier: UpgradeTier }
	| { readonly kind: "declineUpgrade"; readonly index: number }
	| { readonly kind: "acceptTakeover"; readonly index: number }
	| { readonly kind: "declineTakeover"; readonly index: number }
	| { readonly kind: "payFuel" }
	| { readonly kind: "endTurn" }
	| { readonly kind: "sell"; readonly index: number }
	| { readonly kind: "mortgage"; readonly index: number }
	| { readonly kind: "bankrupt" }
	| { readonly kind: "auctionBid"; readonly amount: number }
	| { readonly kind: "auctionDrop" }
	| { readonly kind: "proposeTrade"; readonly offer: TradeOffer }
	| { readonly kind: "respondTrade"; readonly accept: boolean; readonly offer: TradeOffer };

/**
 * The decision context the view store owns around the pure GameState: the
 * landing decision derived once per roll, and the card presentation. Passing
 * it explicitly keeps ai.ts free of any store import (boundary rule) while
 * giving the AI exactly the facts the dialogs see.
 */
export interface AiTurnContext {
	/** The store's turn phase (mirrors game.svelte.ts TurnPhase structurally). */
	readonly phase: "awaitingRoll" | "resolving" | "awaitingEndTurn";
	/** The pending buy/upgrade/takeover prompt, or null. */
	readonly pendingDecision: LandingDecision | null;
	/** The card drawn this roll awaiting presentation, or null. */
	readonly pendingCard: DrawnCard | null;
	/**
	 * The pending trade offer awaiting a response (M7, envelope state), or
	 * null. An AI recipient answers it on its own turn — the single-timer
	 * controller never schedules off-turn trade beats.
	 */
	readonly pendingTrade: TradeOffer | null;
	/**
	 * Recipients the AI pilot flying the ACTIVE seat has already proposed to
	 * this match (M7). Driver-owned memo (the store keeps it in session state,
	 * headless sims keep it per match): an AI never re-proposes to the same
	 * pilot, which is what bounds propose/decline cycles to one beat per pair.
	 */
	readonly proposedTo: readonly number[];
}

/** One profile's risk appetite — every knob the two strategies turn. */
export interface AiProfileSpec {
	/** Credits kept in reserve after a purchase (Buy gate). */
	readonly buyReserve: number;
	/** Credits kept in reserve after building (Upgrade gate). */
	readonly buildReserve: number;
	/** Surplus required beyond a 2× seizure price (Takeover gate). */
	readonly takeoverReserve: number;
	/** Reserve waived when the purchase completes a color pair. */
	readonly pairWaiver: number;
	/** Pay fuel immediately when able, instead of waiting for doubles. */
	readonly paysFuelFreely: boolean;
}

/**
 * The two deterministic strategy profiles. Divergence is table-driven so unit
 * tests can assert both profiles choose differently on identical states.
 */
export const AI_PROFILE_SPECS: Readonly<Record<AiProfile, AiProfileSpec>> = {
	conservative: {
		buyReserve: 350,
		buildReserve: 400,
		takeoverReserve: 600,
		pairWaiver: 250,
		paysFuelFreely: false,
	},
	aggressive: {
		buyReserve: 100,
		buildReserve: 150,
		takeoverReserve: 200,
		pairWaiver: 50,
		paysFuelFreely: true,
	},
};

/** True when the seat is flown by the AI decision engine. */
export function isAiPilot(player: Player): boolean {
	return player.controller === "ai";
}

/** The active pilot (kept local so this module never re-exports game.ts). */
function active(state: GameState): Player {
	return state.players[state.currentPlayerIndex];
}

function specFor(player: Player): AiProfileSpec {
	return AI_PROFILE_SPECS[player.aiProfile];
}

/**
 * True when buying `index` would complete a color pair the buyer already
 * holds one half of (the pair-completion signal both profiles weigh, with
 * different reserve waivers). Galaxies have no pairs, so they never qualify.
 */
function completesPair(state: GameState, playerId: number, index: number): boolean {
	const space = BOARD[index];
	if (space.kind !== "property") return false;
	const group = (space as PropertySpace).colorGroup;
	const sibling = BOARD.find(
		(candidate) =>
			candidate.kind === "property" && candidate.colorGroup === group && candidate.index !== index,
	);
	return sibling !== undefined && state.owners[sibling.index] === playerId;
}

/** The reserve the Buy gate applies after a pair-completion waiver. */
function buyGate(state: GameState, player: Player, index: number, price: number): boolean {
	const spec = specFor(player);
	const waiver = completesPair(state, player.id, index) ? spec.pairWaiver : 0;
	const reserve = Math.max(0, spec.buyReserve - waiver);
	return player.credits - price >= reserve;
}

/**
 * Black Hole escape decision: burn a held Escape Thrusters card (free), pay
 * fuel when the profile says so, or roll for doubles. The engine's 3rd-turn
 * auto-pay guarantees progress even when rolling is chosen every time, so
 * "roll" is always a safe (never-deadlocking) answer.
 */
function chooseEscape(player: Player): AiAction {
	const spec = specFor(player);
	// A held thrusters card is a free release — always burn it.
	if (hasEscapeThrusters(player)) return { kind: "payFuel" };
	if (player.credits < BLACK_HOLE_FUEL_COST) return { kind: "roll" }; // only doubles or auto-pay remain
	if (spec.paysFuelFreely) return { kind: "payFuel" };
	// Conservative: ride out the Event Horizon for free doubles, but break
	// out right before the 3rd trapped turn when the balance is comfortable.
	if (
		player.blackHoleTurns >= BLACK_HOLE_MAX_TURNS - 1 &&
		player.credits >= BLACK_HOLE_FUEL_COST + spec.buyReserve
	) {
		return { kind: "payFuel" };
	}
	return { kind: "roll" };
}

/** Buy/Pass for an unclaimed landing: reserves + pair completion + profile. */
function choosePurchase(
	state: GameState,
	player: Player,
	decision: Extract<LandingDecision, { kind: "buy" }>,
): AiAction {
	// The engine refuses unaffordable purchases — passing is the only legal move.
	if (player.credits < decision.price) return { kind: "pass", index: decision.index };
	return buyGate(state, player, decision.index, decision.price)
		? { kind: "buy", index: decision.index }
		: { kind: "pass", index: decision.index };
}

/**
 * Upgrade decision: Starbase when unlocked and affordable, otherwise an
 * Outpost while the profile's cash buffer stays safe; decline when it doesn't.
 */
function chooseUpgrade(
	player: Player,
	decision: Extract<LandingDecision, { kind: "upgrade" }>,
): AiAction {
	const spec = specFor(player);
	if (decision.canStarbase && player.credits - starbaseCost(decision.index) >= spec.buildReserve) {
		return { kind: "build", index: decision.index, tier: "starbase" };
	}
	if (decision.level < 3 && player.credits - outpostCost(decision.index) >= spec.buildReserve) {
		return { kind: "build", index: decision.index, tier: "outpost" };
	}
	return { kind: "declineUpgrade", index: decision.index };
}

/**
 * Hostile Takeover decision: aggressive seizes anything affordable with a
 * thin surplus; conservative only seizes pair completions with a fat one.
 * Declining falls back to paying the rent (the M2 machinery).
 */
function chooseTakeover(
	state: GameState,
	player: Player,
	decision: Extract<LandingDecision, { kind: "takeover" }>,
): AiAction {
	const spec = specFor(player);
	const affordable = player.credits >= decision.price + spec.takeoverReserve;
	const pairWorthy = completesPair(state, player.id, decision.index);
	if (affordable && (spec.paysFuelFreely || pairWorthy)) {
		return { kind: "acceptTakeover", index: decision.index };
	}
	return { kind: "declineTakeover", index: decision.index };
}

/**
 * The profile thresholds for accepting an AI-received offer, scored by
 * `evaluateTradeFor` (received value − given value, pair/galaxy premiums
 * included). Conservative needs a clear win; aggressive accepts anything
 * that is not clearly bad — the divergence is table-tested, never vibes.
 */
export const AI_TRADE_THRESHOLDS: Readonly<Record<AiProfile, number>> = {
	conservative: 100,
	aggressive: -25,
};

/** The AI's bid/drop decision for one auction beat (the actor's seat). */
export type AuctionDecision = Extract<
	AiAction,
	{ readonly kind: "auctionBid" } | { readonly kind: "auctionDrop" }
>;

/**
 * What the space is worth to this bidder: the shared `assetValueFor` formula
 * (list price + pair-completion premium for planets; + the capitalized
 * marginal galaxy rent step for Warp Gates). One formula for auctions AND
 * trades — they can never value the same asset differently.
 */
export function auctionValuation(state: GameState, player: Player, index: number): number {
	const space = BOARD[index];
	const assets: TradeAssets =
		space.kind === "galaxy"
			? { credits: 0, planetIndexes: [], galaxyIndexes: [index], thrusters: 0 }
			: { credits: 0, planetIndexes: [index], galaxyIndexes: [], thrusters: 0 };
	return assetValueFor(state, player.id, assets);
}

/**
 * The deterministic auction policy for one beat:
 * - ceiling = min(valuation, credits − buyReserve): never overbid cash, never
 *   breach the profile's post-purchase reserve appetite;
 * - ceiling below the minimum next bid ⇒ DROP (this is the skip-insolvent /
 *   overpriced exit — the roster gate at open already removed the truly broke);
 * - last bidder standing ⇒ bid the minimum and take the final-call win;
 * - opening entry at the minimum bid; once contested, counter AT the ceiling
 *   (the auction converges in a handful of beats — "fast Orbital Auctions").
 */
export function chooseAuctionAction(state: GameState, actor: Player): AuctionDecision {
	const auction = state.auction;
	if (auction === null) throw new Error("chooseAuctionAction requires an open auction.");
	const spec = specFor(actor);
	const valuation = auctionValuation(state, actor, auction.index);
	const ceiling = Math.min(valuation, actor.credits - spec.buyReserve);
	const floor = minNextBid(auction);
	if (floor > ceiling) return { kind: "auctionDrop" };
	if (auction.activeBidders.length === 1) return { kind: "auctionBid", amount: floor };
	const amount = auction.currentBid === 0 ? auction.startBid : ceiling;
	return { kind: "auctionBid", amount };
}

/**
 * The AI recipient's verdict on a pending offer: score it with the shared
 * valuation and compare against the profile threshold. Total — never throws,
 * never stalls: the driver simply applies accept/decline.
 */
export function chooseTradeResponse(
	state: GameState,
	player: Player,
	offer: TradeOffer,
): Extract<AiAction, { readonly kind: "respondTrade" }> {
	const score = evaluateTradeFor(state, player.id, offer);
	return {
		kind: "respondTrade",
		accept: score >= AI_TRADE_THRESHOLDS[player.aiProfile],
		offer,
	};
}

/**
 * The AI proposer's search: a credits-for-pair-sibling buyout. The AI holds
 * one half of a color pair, a solvent rival holds the other bare/unmortgaged
 * half, and the AI can pay 1.5× the list price while keeping its reserve.
 * Deterministic pick: cheapest buyout, ties → lowest ring index. Returns null
 * when there is nothing worth proposing (or the recipient was already
 * approached this match — the proposedTo memo).
 */
export function findPairBuyout(
	state: GameState,
	player: Player,
	proposedTo: readonly number[],
): TradeOffer | null {
	const spec = specFor(player);
	let best: { cost: number; index: number; toId: number } | null = null;
	for (const space of BOARD) {
		if (space.kind !== "property") continue;
		const group = BOARD.filter(
			(candidate): candidate is PropertySpace =>
				candidate.kind === "property" && candidate.colorGroup === space.colorGroup,
		);
		const owned = group.filter((candidate) => state.owners[candidate.index] === player.id);
		if (owned.length !== 1) continue;
		const sibling = group.find((candidate) => candidate.index !== owned[0].index);
		if (sibling === undefined) continue;
		const ownerId = state.owners[sibling.index];
		if (ownerId === undefined || ownerId === player.id) continue;
		const owner = state.players.find((candidate) => candidate.id === ownerId);
		if (owner === undefined || owner.isEliminated) continue;
		// Upgraded or mortgaged holdings can never change hands.
		if (upgradeLevel(state, sibling.index) > 0 || state.mortgaged[sibling.index] === true) {
			continue;
		}
		// One proposal per recipient per match bounds the exchange loop.
		if (proposedTo.includes(ownerId)) continue;
		const cost = Math.round(sibling.price * (1 + TRADE_PAIR_PREMIUM));
		if (cost > player.credits - spec.buyReserve) continue;
		if (best === null || cost < best.cost || (cost === best.cost && sibling.index < best.index)) {
			best = { cost, index: sibling.index, toId: ownerId };
		}
	}
	if (best === null) return null;
	return {
		fromId: player.id,
		toId: best.toId,
		from: { credits: best.cost, planetIndexes: [], galaxyIndexes: [], thrusters: 0 },
		to: { credits: 0, planetIndexes: [best.index], galaxyIndexes: [], thrusters: 0 },
		proposedTurn: state.turnCount,
	};
}

/**
 * Liquidation policy: sell the lowest-sell-value upgrade tier first (least
 * rent impact, asset stays standing), then mortgage the cheapest holding,
 * and declare bankruptcy only when nothing is left to raise. Proceeds pay
 * the debt down automatically, so callers simply re-ask after every sale.
 */
export function chooseLiquidationAction(state: GameState): AiAction | null {
	const demand = state.liquidation;
	if (demand === null) return null;
	const player = active(state);
	const holdings = Object.keys(state.owners)
		.map(Number)
		.filter((index) => state.owners[index] === player.id)
		.sort((a, b) => a - b);

	const withUpgrades = holdings.filter((index) => upgradeLevel(state, index) > 0);
	if (withUpgrades.length > 0) {
		let best = withUpgrades[0];
		for (const index of withUpgrades) {
			const candidate = sellValue(index, upgradeLevel(state, index));
			const current = sellValue(best, upgradeLevel(state, best));
			if (candidate < current) best = index;
		}
		return { kind: "sell", index: best };
	}
	const mortgageable = holdings.filter(
		(index) => upgradeLevel(state, index) === 0 && state.mortgaged[index] !== true,
	);
	if (mortgageable.length > 0) {
		let best = mortgageable[0];
		for (const index of mortgageable) {
			if (mortgageProceeds(index) < mortgageProceeds(best)) best = index;
		}
		return { kind: "mortgage", index: best };
	}
	return { kind: "bankrupt" };
}

/**
 * The AI's next action for the current decision point, or null when there is
 * nothing for an AI to do (match over, human seat, or a state the controller
 * must handle itself). Pure and deterministic: identical inputs always yield
 * the identical action.
 */
export function chooseAiAction(state: GameState, context: AiTurnContext): AiAction | null {
	if (state.winner !== null) return null;

	// M7: an open auction owns the table — the ACTOR (whoever they are, not
	// necessarily the active pilot) decides, so a human-active-player auction
	// with an AI bidder still gets its beat from the controller.
	const auction = state.auction;
	if (auction !== null) {
		const actor = state.players.find((player) => player.id === auction.turnPlayerId);
		if (actor === undefined || actor.isEliminated || !isAiPilot(actor)) return null;
		return chooseAuctionAction(state, actor);
	}

	const player = active(state);
	if (!isAiPilot(player) || player.isEliminated) return null;

	// The card presentation owns the turn until dismissed.
	if (context.pendingCard !== null) return { kind: "dismissCard" };
	// An open debt outranks everything else (fuel debt can arise mid-phase).
	const liquidation = chooseLiquidationAction(state);
	if (liquidation !== null) return liquidation;
	// M7: answer a pending trade addressed to this AI before anything else —
	// the offer never blocks the turn, but it outranks the landing decision.
	if (context.pendingTrade !== null && context.pendingTrade.toId === player.id) {
		return chooseTradeResponse(state, player, context.pendingTrade);
	}

	const decision = context.pendingDecision;
	if (decision !== null && decision.kind !== "none" && decision.kind !== "rent") {
		if (decision.kind === "buy") return choosePurchase(state, player, decision);
		if (decision.kind === "upgrade") return chooseUpgrade(player, decision);
		if (decision.kind === "takeover") return chooseTakeover(state, player, decision);
	}

	if (context.phase === "awaitingRoll") {
		// M7: maybe float a pair-completion buyout before rolling — at most one
		// per turn (the pending-offer guard) and once per recipient (the memo).
		if (context.pendingTrade === null && !player.inBlackHole) {
			const proposal = findPairBuyout(state, player, context.proposedTo);
			if (proposal !== null) return { kind: "proposeTrade", offer: proposal };
		}
		return player.inBlackHole ? chooseEscape(player) : { kind: "roll" };
	}
	if (context.phase === "awaitingEndTurn") return { kind: "endTurn" };
	return null;
}

/**
 * Applies an AI action to the state purely — the headless twin of the view
 * controller's dispatch table (used by deterministic balance simulations).
 * `rng` drives the dice inside `rollDiceAndMove`; every other transition is
 * fully determined by the action itself. Callers check `winner` before the
 * "endTurn" action, exactly like the view store does.
 */
export function applyAiAction(state: GameState, action: AiAction, rng: () => number): GameState {
	switch (action.kind) {
		case "roll":
			return rollDiceAndMove(state, undefined, rng);
		case "dismissCard":
			return state; // presentation is a view concern; headless settles immediately
		case "buy":
			return buyProperty(state, action.index);
		case "pass":
			// M7: a pass on an unclaimed landing routes to the Orbital Auction
			// (the headless twin of the store's pass() — sims resolve the gavel).
			return passToAuction(state, action.index);
		case "build":
			return buildUpgrade(state, action.index, action.tier);
		case "declineUpgrade":
			return skipUpgrade(state, action.index);
		case "acceptTakeover":
			return acceptTakeover(state, action.index);
		case "declineTakeover":
			return payRent(state);
		case "payFuel":
			return payFuelAndRelease(state);
		case "endTurn":
			return endTurn(state);
		case "sell":
			return sellUpgrade(state, action.index);
		case "mortgage":
			return mortgageProperty(state, action.index);
		case "bankrupt":
			return declareBankruptcy(state);
		case "auctionBid": {
			const open = state.auction;
			if (open === null) throw new Error("No Orbital Auction is open.");
			return auctionBid(state, open.turnPlayerId, action.amount);
		}
		case "auctionDrop": {
			const open = state.auction;
			if (open === null) throw new Error("No Orbital Auction is open.");
			return auctionDrop(state, open.turnPlayerId);
		}
		case "proposeTrade":
			// Logs the proposal; the offer itself lives outside GameState (the
			// save envelope in the view, a driver variable in headless sims).
			return proposeTradeOffer(state, action.offer);
		case "respondTrade": {
			if (!action.accept) {
				return logTradeDecline(state, action.offer, "the valuation came up short");
			}
			// Accept re-validates against the LIVE state (the world drifts while
			// an offer waits) — a stale offer is declined with its reason logged.
			const rejection = validateTradeOffer(state, action.offer);
			if (rejection !== null) {
				return logTradeDecline(state, action.offer, tradeRejectionText(rejection));
			}
			return executeTrade(state, action.offer);
		}
	}
}
