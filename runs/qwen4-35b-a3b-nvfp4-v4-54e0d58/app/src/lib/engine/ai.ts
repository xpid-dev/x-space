import {
	AGGRESSIVE_FUEL_BUFFER,
	type AiRng,
	auctionReserveFor,
	breaksPair,
	buildReserveFor,
	buyReserveFor,
	completesPair,
	galaxyTradeValue,
	liquidationOrder,
	mortgageCandidates,
	priceOf,
	redeemReserveFor,
	sellCandidates,
	starbaseReserveFor,
	THRUSTER_TRADE_VALUE,
	takeoverSlackFor,
} from "./ai-profiles";
import { AUCTION_INCREMENT, auctionCursorPlayer, auctionOpeningBid } from "./auction";
import { BOARD, spaceAt } from "./board";
import {
	canBuildOutpost,
	canBuildStarbase,
	canRedeemAt,
	OUTPOST_COST,
	redeemCostOf,
	STARBASE_COST,
} from "./economy";
import { FUEL_COST } from "./game";
import { evaluateTrade } from "./trade";
import type { AiProfileId, GameState, LandingDecision, Structure, TradeOffer } from "./types";

/**
 * Pure AI decision engine (docs/7-milestone-ai-opponents.md §2): deterministic
 * strategy profiles over the existing engine transitions. Zero Svelte/DOM/
 * localStorage imports — the view layer (stores/ai.svelte.ts) feeds it turn
 * markers and executes the returned action through the GameStore; it never
 * mutates state and never re-implements a game formula (every legality check
 * here is a canonical economy.ts/debt.ts predicate).
 *
 * Profile contract: the dials and the leaf evaluations behind them live in
 * ai-profiles.ts (M8 extraction). Conservative stays the frozen M4/M5
 * balance-bot policy VERBATIM; Aggressive diverges on every dial. This module
 * owns the decision order — precedence, landing/debt/escape/auction/trade
 * choices — and imports ai-profiles.ts one-way (never the reverse).
 *
 * Determinism: decisions are pure functions of (state, profile); the injected
 * `rng` is used ONLY for documented Aggressive tie-breaks (equal-impact
 * liquidation candidates), so seeded runs replay identically.
 *
 * Deviation note (RFC): the RFC sketch listed an `escape-roll` variant; the
 * Black Hole doubles attempt IS the generic `roll` action (the store's roll()
 * owns trapped-roll semantics), so a second variant would be dead code.
 */

/** Every action the view-layer controller can execute through the GameStore. */
export type AiAction =
	| { readonly kind: "roll" }
	| { readonly kind: "buy" }
	| { readonly kind: "pass-buy" }
	| { readonly kind: "build"; readonly structure: Structure }
	| { readonly kind: "skip-upgrade" }
	| { readonly kind: "takeover-accept" }
	| { readonly kind: "takeover-decline" }
	| { readonly kind: "escape-thrusters" }
	| { readonly kind: "escape-fuel" }
	| { readonly kind: "sell"; readonly spaceIndex: number }
	| { readonly kind: "mortgage"; readonly spaceIndex: number }
	| { readonly kind: "redeem"; readonly spaceIndex: number }
	| { readonly kind: "bankrupt" }
	| { readonly kind: "auction-bid"; readonly amount: number }
	| { readonly kind: "auction-drop" }
	| { readonly kind: "end-turn" };

/** Turn markers the controller knows but the engine does not (view flags). */
export interface AiTurnContext {
	readonly state: GameState;
	/** The pending landing prompt (buy/upgrade/takeover), or null. */
	readonly decision: LandingDecision | null;
	/** Whether the active player already rolled/escaped this turn. */
	readonly hasRolled: boolean;
}

/**
 * The profile driving the current decision: the active seat's AI profile when
 * it is an AI seat, otherwise the conservative baseline (headless simulations
 * use it as the human-proxy policy; the view layer never queries AI seats'
 * human neighbors).
 */
export function aiProfileFor(state: GameState): AiProfileId {
	const active = state.players[state.currentPlayerIndex];
	if (active?.controller !== "ai") return "conservative";
	return active.aiProfile;
}

function resolveDebt(state: GameState, profile: AiProfileId, rng: AiRng): AiAction {
	const active = state.players[state.currentPlayerIndex];
	if (!active) return { kind: "end-turn" };
	const sellable = sellCandidates(state, active);
	if (sellable.length > 0) {
		const index = liquidationOrder(profile, sellable, (candidate) => priceOf(candidate), rng);
		if (index >= 0) return { kind: "sell", spaceIndex: index };
	}
	const mortgageable = mortgageCandidates(state, active);
	if (mortgageable.length > 0) {
		const index = liquidationOrder(
			profile,
			mortgageable,
			(candidate) => (breaksPair(state, active.id, candidate) ? 1 : 0) * 1000 + priceOf(candidate),
			rng,
		);
		if (index >= 0) return { kind: "mortgage", spaceIndex: index };
	}
	return { kind: "bankrupt" };
}

function decideLanding(
	state: GameState,
	decision: LandingDecision,
	profile: AiProfileId,
): AiAction {
	const active = state.players[state.currentPlayerIndex];
	if (!active) return { kind: "end-turn" };
	switch (decision.kind) {
		case "buy": {
			const space = spaceAt(decision.spaceIndex);
			// A buy decision only ever fires on buyable spaces; the guard
			// mirrors the balance bot's defensive pass.
			if (space.kind !== "property" && space.kind !== "galaxy") {
				return { kind: "pass-buy" };
			}
			const reserve = buyReserveFor(profile, state, active, decision.spaceIndex);
			return active.credits >= space.price + reserve ? { kind: "buy" } : { kind: "pass-buy" };
		}
		case "upgrade": {
			if (
				canBuildOutpost(state, decision.spaceIndex) &&
				active.credits >= OUTPOST_COST + buildReserveFor(profile)
			) {
				return { kind: "build", structure: "outpost" };
			}
			if (
				canBuildStarbase(state, decision.spaceIndex) &&
				active.credits >= STARBASE_COST + starbaseReserveFor(profile)
			) {
				return { kind: "build", structure: "starbase" };
			}
			return { kind: "skip-upgrade" };
		}
		case "takeover": {
			const slack = takeoverSlackFor(profile);
			return active.credits >= decision.price + slack
				? { kind: "takeover-accept" }
				: { kind: "takeover-decline" };
		}
	}
}

/**
 * Black Hole escape at turn start. Conservative pilots ride out the trap
 * (free doubles chance, fuel auto-pays on the 3rd trapped roll — the pinned
 * bot's exact semantics). Aggressive pilots burn held thrusters, then buy
 * fuel above their buffer, and only roll for doubles when cash-strapped.
 */
function decideEscape(state: GameState, profile: AiProfileId): AiAction {
	const active = state.players[state.currentPlayerIndex];
	if (!active) return { kind: "roll" };
	if (profile === "conservative") return { kind: "roll" };
	if (active.heldCards.length > 0) return { kind: "escape-thrusters" };
	if (active.credits >= FUEL_COST + AGGRESSIVE_FUEL_BUFFER) return { kind: "escape-fuel" };
	return { kind: "roll" };
}

/** Turn-start mortgage redemption opportunity, or null when none is affordable. */
function redeemOpportunity(state: GameState, profile: AiProfileId): number {
	const active = state.players[state.currentPlayerIndex];
	if (!active) return -1;
	const reserve = redeemReserveFor(profile);
	for (const space of BOARD) {
		if (space.kind !== "property" && space.kind !== "galaxy") continue;
		if (!canRedeemAt(state, space.index)) continue;
		if (active.credits >= redeemCostOf(space.price) + reserve) return space.index;
	}
	return -1;
}

/**
 * The cursor seat's Orbital Auction decision: bid the smallest useful raise
 * when the space is worth it (reserve-aware, pair/galaxy synergy-aware, never
 * above credits), otherwise drop out. Pure and deterministic — the driver
 * only calls this while the cursor seat is an AI (or the conservative proxy
 * in headless simulations).
 */
function decideAuction(state: GameState): AiAction {
	const auction = state.auction;
	if (!auction) return { kind: "end-turn" };
	const bidder = auctionCursorPlayer(state, auction);
	if (!bidder) return { kind: "auction-drop" };
	const profile: AiProfileId = bidder.controller === "ai" ? bidder.aiProfile : "conservative";
	const space = spaceAt(auction.spaceIndex);
	const price = space.kind === "property" || space.kind === "galaxy" ? space.price : 0;
	const reserve = auctionReserveFor(profile);
	let willingness = price - reserve;
	if (space.kind === "property" && completesPair(state, bidder.id, auction.spaceIndex)) {
		// Pair completion doubles rent at every tier — worth a premium.
		willingness += profile === "conservative" ? price * 0.25 : price * 0.5;
	}
	if (space.kind === "galaxy") {
		willingness += profile === "conservative" ? 20 : 50;
	}
	const floor = auctionOpeningBid(price);
	const next = auction.currentBid === 0 ? floor : auction.currentBid + AUCTION_INCREMENT;
	const amount = Math.min(Math.max(0, willingness), next);
	if (amount > auction.currentBid && amount >= floor && amount <= bidder.credits) {
		return { kind: "auction-bid", amount };
	}
	return { kind: "auction-drop" };
}

/**
 * Deterministic AI trade valuation (M7): the RECIPIENT weighs what lands in
 * its hands against what leaves them — list prices plus pair/galaxy synergy,
 * minus the strategic cost of breaking its own intact pair. Accepts
 * fair-or-better offers, rejects lopsided ones. Pure: never throws (illegal
 * offers simply read as rejected), no rng.
 */
export function evaluateAiTrade(
	state: GameState,
	offer: TradeOffer,
	profile: AiProfileId,
): boolean {
	if (evaluateTrade(state, offer) !== null) return false;
	const aggressive = profile === "aggressive";
	let received = offer.creditsFrom;
	let given = offer.creditsTo;
	const galaxyValue = galaxyTradeValue(profile);
	for (const index of offer.spacesFrom) {
		// Estates the recipient ACQUIRES.
		const space = spaceAt(index);
		if (space.kind === "galaxy") {
			received += galaxyValue; // joins the recipient's fleet rent table
			continue;
		}
		if (space.kind !== "property") continue;
		received += space.price;
		if (completesPair(state, offer.toId, index)) {
			// Completing the recipient's color pair doubles rent at every tier.
			received += aggressive ? space.price * 0.5 : space.price * 0.25;
		}
	}
	for (const index of offer.spacesTo) {
		// Estates the recipient GIVES AWAY.
		const space = spaceAt(index);
		if (space.kind === "galaxy") {
			given += galaxyValue; // the fleet rent table shrinks
			continue;
		}
		if (space.kind !== "property") continue;
		given += space.price;
		if (breaksPair(state, offer.toId, index)) {
			// Breaking the recipient's intact pair costs the doubled-rent engine.
			given += aggressive ? space.price * 0.5 : space.price;
		}
	}
	received += offer.thrustersFrom * THRUSTER_TRADE_VALUE;
	given += offer.thrustersTo * THRUSTER_TRADE_VALUE;
	return received >= given;
}

/**
 * The single AI decision point: total (never throws), deterministic in
 * (state, profile, rng). Precedence mirrors the view-layer turn gates —
 * a live auction first, then debt, then the landing prompt, then turn-start
 * choices (redeem → escape → roll), otherwise End Turn.
 */
export function chooseAiAction(ctx: AiTurnContext, rng: AiRng = Math.random): AiAction {
	const { state, decision, hasRolled } = ctx;
	if (state.winnerId !== null) return { kind: "end-turn" };
	if (state.auction !== null) return decideAuction(state);
	if (state.pendingDebt !== null) {
		return resolveDebt(state, aiProfileFor(state), rng);
	}
	if (decision) return decideLanding(state, decision, aiProfileFor(state));
	if (!hasRolled) {
		const redeemIndex = redeemOpportunity(state, aiProfileFor(state));
		if (redeemIndex >= 0) return { kind: "redeem", spaceIndex: redeemIndex };
		const active = state.players[state.currentPlayerIndex];
		if (active?.inBlackHole) return decideEscape(state, aiProfileFor(state));
		return { kind: "roll" };
	}
	return { kind: "end-turn" };
}
