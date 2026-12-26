/**
 * Pure, deterministic AI decision engine. Zero Svelte/DOM/localStorage
 * imports (arch-boundary enforced). `chooseAiAction` never mutates state
 * and never duplicates game formulas: it reads existing helpers
 * (calculateRent, upgradeCost, mortgageValue, sellBackValue,
 * galaxyCount, ownsFullPair) and returns a decision the view executes
 * through the ordinary engine transitions.
 *
 * Contexts carry what the engine does not retain: the settled landing
 * offer (RollResult), an unpaid debt (pendingDebt), a drawn card, or an
 * idle turn. The view resolves one decision per step and re-asks after
 * every state change, so liquidation is a bounded retry loop over
 * asset count, never a batch.
 *
 * RNG is injected and consulted ONLY inside the profile's borderline
 * band around the reserve threshold — every other decision is a pure
 * function of state and profile, so identical seeds reproduce matches.
 */

import { type AuctionState, auctionIncrement, openingBid } from "./auction";
import { spaceAt } from "./board";
import { galaxyCount, isPriced, mortgageValue, pairPartner, sellBackValue } from "./economy";
import { activePlayer } from "./players";
import { type AiProfile, aiProfileById } from "./setup";
import type { GameState, LandingInfo, Player } from "./types";
import { FUEL_ESCAPE_COST } from "./types";
import { prospectiveRent } from "./valuation";

export type AiContext =
	| { kind: "landing"; landing: LandingInfo }
	| { kind: "trapped" }
	| { kind: "debt"; spaceIndex: number; ownerId: number; amount: number }
	| { kind: "card" }
	| { kind: "idle" };

export type AiDecision =
	| { kind: "buy" }
	| { kind: "pass" }
	| { kind: "build" }
	| { kind: "skip-upgrade" }
	| { kind: "takeover" }
	| { kind: "decline-takeover" }
	| { kind: "pay-fuel" }
	| { kind: "roll" }
	| { kind: "pay-debt" }
	| { kind: "liquidate"; spaceIndex: number; action: "sell" | "mortgage" }
	| { kind: "bankrupt" }
	| { kind: "dismiss-card" }
	| { kind: "end-turn" };

function profileFor(state: GameState): AiProfile {
	return aiProfileById(activePlayer(state)?.aiProfile ?? null);
}

/**
 * Buy attractiveness score: prospective base rent, doubled when the buy
 * completes a color pair, plus a Galaxy-count bonus. Used only for the
 * borderline tie-break ordering — the reserve threshold decides first.
 */
export function scoreBuy(state: GameState, playerId: number, spaceIndex: number): number {
	const space = spaceAt(spaceIndex);
	if (!isPriced(space)) return 0;
	let score = prospectiveRent(state, playerId, spaceIndex);
	if (space.kind === "property") {
		const partnerIndex = pairPartner(space);
		if (
			partnerIndex !== undefined &&
			state.properties[partnerIndex]?.ownerId === playerId &&
			!state.properties[partnerIndex]?.mortgaged
		) {
			score *= 2;
		}
	}
	if (space.kind === "galaxy") score += galaxyCount(state, playerId) * 10;
	return score;
}

function pairCompleting(state: GameState, playerId: number, spaceIndex: number): boolean {
	const space = spaceAt(spaceIndex);
	if (space.kind !== "property") return false;
	const partnerIndex = pairPartner(space);
	return (
		partnerIndex !== undefined &&
		state.properties[partnerIndex]?.ownerId === playerId &&
		!state.properties[partnerIndex]?.mortgaged
	);
}

function decideBuy(
	state: GameState,
	player: Player,
	profile: AiProfile,
	price: number,
	spaceIndex: number,
	rng: () => number,
): AiDecision {
	const post = player.credits - price;
	const completesPair = pairCompleting(state, player.id, spaceIndex);
	// Pair completions unlock Starbases and double rent: worth a thinner
	// reserve than a speculative single.
	const threshold = completesPair ? Math.min(profile.reserveCredits, 100) : profile.reserveCredits;
	if (post >= threshold) return { kind: "buy" };
	if (Math.abs(post - threshold) <= profile.borderlineBand) {
		return rng() < 0.5 ? { kind: "buy" } : { kind: "pass" };
	}
	return { kind: "pass" };
}

function decideTakeover(
	state: GameState,
	player: Player,
	profile: AiProfile,
	price: number,
	spaceIndex: number,
): AiDecision {
	const post = player.credits - price;
	const threshold = pairCompleting(state, player.id, spaceIndex)
		? profile.reserveCredits * 0.5
		: profile.reserveCredits;
	return post >= threshold ? { kind: "takeover" } : { kind: "decline-takeover" };
}

function decideEscape(player: Player, profile: AiProfile): AiDecision {
	if (player.credits < FUEL_ESCAPE_COST) return { kind: "roll" };
	// Aggressive burns fuel at once; Conservative waits until a failed
	// escape roll (blackHoleTurns >= 1) or a fat treasury. Escape
	// Thrusters are consumed automatically by the engine, so there is
	// no thruster decision here.
	if (profile.id === "aggressive") return { kind: "pay-fuel" };
	if (player.blackHoleTurns >= 1 || player.credits >= 400) return { kind: "pay-fuel" };
	return { kind: "roll" };
}

function decideLiquidation(state: GameState, player: Player): AiDecision {
	const holdings = Object.entries(state.properties)
		.filter(([, prop]) => prop.ownerId === player.id)
		.map(([index, prop]) => ({ index: Number(index), ...prop }));
	// 1. Sell developments, lowest tier first (then lowest sell-back
	// value) — preserves higher-tier income for the least cash raised
	// per step and keeps mortgaging as a last resort.
	const sellable = holdings
		.filter((h) => h.tier > 0 && !h.mortgaged && spaceAt(h.index).kind === "property")
		.sort((a, b) => {
			if (a.tier !== b.tier) return a.tier - b.tier;
			return (
				(sellBackValue(spaceAt(a.index), a.tier) ?? 0) -
				(sellBackValue(spaceAt(b.index), b.tier) ?? 0)
			);
		})[0];
	if (sellable) return { kind: "liquidate", spaceIndex: sellable.index, action: "sell" };
	// 2. Mortgage tier-0 holdings, preferring non-pair, non-Galaxy
	// cheapest first so full pairs and Galaxies survive.
	const mortgageable = holdings
		.filter((h) => h.tier === 0 && !h.mortgaged)
		.map((h) => {
			const space = spaceAt(h.index);
			const pairProtected = pairCompleting(state, player.id, h.index);
			return {
				...h,
				protected: pairProtected || space.kind === "galaxy",
				value: mortgageValue(space) ?? 0,
			};
		})
		.sort((a, b) => Number(a.protected) - Number(b.protected) || a.value - b.value);
	const target = mortgageable[0];
	if (target) return { kind: "liquidate", spaceIndex: target.index, action: "mortgage" };
	// Nothing legal left: bankruptcy is the only honest outcome.
	return { kind: "bankrupt" };
}

export function chooseAiAction(
	state: GameState,
	context: AiContext,
	rng: () => number = Math.random,
): AiDecision {
	const player = activePlayer(state);
	if (!player || player.bankrupt) return { kind: "end-turn" };
	const profile = profileFor(state);
	switch (context.kind) {
		case "idle":
			return { kind: "end-turn" };
		case "card":
			return { kind: "dismiss-card" };
		case "trapped":
			return decideEscape(player, profile);
		case "debt":
			if (player.credits >= context.amount) return { kind: "pay-debt" };
			return decideLiquidation(state, player);
		case "landing": {
			const landing = context.landing;
			switch (landing.kind) {
				case "buy":
					return player.credits >= landing.price
						? decideBuy(state, player, profile, landing.price, landing.spaceIndex, rng)
						: { kind: "pass" };
				case "upgrade":
					return player.credits - landing.cost >= profile.upgradeBuffer
						? { kind: "build" }
						: { kind: "skip-upgrade" };
				case "upgrade-locked":
					return { kind: "skip-upgrade" };
				case "takeover":
					return decideTakeover(state, player, profile, landing.price, landing.spaceIndex);
				case "rent":
					// Affordable rent is auto-paid by the view before any
					// debt context exists; an unaffordable rent landing is
					// exactly a debt decision.
					return player.credits >= landing.amount
						? { kind: "pay-debt" }
						: decideLiquidation(state, player);
				case "card":
					return { kind: "dismiss-card" };
				case "none":
					return { kind: "end-turn" };
			}
		}
	}
}

/**
 * Deterministic auction bidding (no RNG). Cap = min(credits - profile
 * reserve, value cap); value cap is a profile fraction of list price
 * (Conservative 60% / Aggressive 90%), raised by pair-completion and
 * Galaxy synergy. Bids only the next increment, and only when it fits
 * the cap — so an AI never bids cash it cannot afford or overpay.
 */
export function chooseAuctionBid(
	state: GameState,
	auction: AuctionState,
	player: Player,
): { kind: "bid"; amount: number } | { kind: "drop" } {
	const profile = aiProfileById(player.aiProfile);
	const price = auction.listPrice;
	let valueCap = price * (profile.id === "aggressive" ? 0.9 : 0.6);
	if (pairCompleting(state, player.id, auction.spaceIndex)) valueCap += price * 0.15;
	const space = spaceAt(auction.spaceIndex);
	if (space.kind === "galaxy" && galaxyCount(state, player.id) >= 1) valueCap += price * 0.1;
	// Synergy is a bounded bonus on top of the fraction cap, never past
	// the profile's own ceiling plus the bonus allowance.
	valueCap = Math.min(valueCap, price * (profile.id === "aggressive" ? 1.0 : 0.75));
	const cap = Math.min(player.credits - profile.reserveCredits, Math.floor(valueCap));
	const next =
		auction.currentBid === 0
			? openingBid(price)
			: auction.currentBid + auctionIncrement(auction.currentBid);
	return next <= cap ? { kind: "bid", amount: next } : { kind: "drop" };
}
