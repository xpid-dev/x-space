/**
 * Pure AI decision engine (M6, docs/7-milestone-ai-opponents.md §2).
 *
 * Zero Svelte/DOM/localStorage/timers imports and no RNG side effects: the
 * caller injects every random draw (dice for rolls, tie-breaks for liquidation
 * order). `chooseAiAction` reads state only — it never mutates and never
 * duplicates game formulas; `applyAiAction` maps one action onto exactly one
 * existing engine transition so the view-layer controller (stores/ai.svelte.ts)
 * and the headless balance sims share a single action→engine contract.
 *
 * Strategy profiles (both deterministic, both sensible):
 *  - conservative — deep cash reserves, pair-completion discipline, keeps the
 *    Starbase crown until forced, and liquidates lowest-impact assets first.
 *  - aggressive — thin reserves, rapid expansion, takes non-pair takeovers
 *    when liquid, and converts its hardest assets to cash fastest in debt.
 */

import { auctionMinNextBid, auctionOpeningBid, claimAuction, dropOut, placeBid } from "./auction";
import { BOARD, getSpace } from "./board";
import { drawPendingCard } from "./cards";
import {
	acceptTakeover,
	build,
	buy,
	declineTakeover,
	pass,
	pendingAction,
	skipUpgrade,
	takeoverOffer,
	upgradeOptions,
} from "./economy";
import { declareBankruptcy, mortgageProperty, sellStructure } from "./economy-liquidation";
import { endTurn, FUEL_COST_CR, resolveBlackHole, rollDiceAndMove, rollTwoDice } from "./game";
import { findPlayer } from "./players";
import type { AiProfileId, GameState, Player, SeatController, TurnOutcome } from "./types";

export type { AiProfileId, SeatController };

/** The single move a liquidation AI chooses while the debt gate is open. */
export type LiquidationMove =
	| { readonly kind: "sell"; readonly tile: number; readonly tier: "outpost" | "starbase" }
	| { readonly kind: "mortgage"; readonly tile: number }
	| { readonly kind: "bankrupt" };

/**
 * Every decision the AI pilot can take, mapped 1:1 onto existing engine
 * transitions. `tier` is only meaningful for `build` landings. The `card`
 * kind is a non-decision pacing beat (draw → reveal → acknowledge); the
 * dispatcher applies the draw, and the caller commits the reveal.
 */
export type AiAction =
	| { readonly kind: "roll" }
	| { readonly kind: "endTurn" }
	| { readonly kind: "card" }
	| { readonly kind: "blackHole"; readonly choice: "fuel" | "thruster" | "hold" }
	| {
			readonly kind: "landing";
			readonly choice:
				| "buy"
				| "pass"
				| "build"
				| "skipUpgrade"
				| "acceptTakeover"
				| "declineTakeover";
			readonly tier?: "outpost" | "starbase";
	  }
	| { readonly kind: "liquidation"; readonly move: LiquidationMove }
	| {
			readonly kind: "auction";
			readonly choice: "bid" | "drop" | "claim";
			/** Bid amount in CR — only meaningful for `bid` (engine re-validates). */
			readonly amount?: number;
	  };

/** Tunable knobs per profile — the whole personality difference lives here. */
interface AiProfileKnobs {
	/** Credits kept back after claiming a non-pair sector. */
	readonly buyReserve: number;
	/** Credits kept back after a pair-completing claim. */
	readonly pairReserve: number;
	/** Extra reserve demanded for a Galaxy while owning no other gates. */
	readonly galaxySpeculation: number;
	/** Credits kept back after raising one Outpost. */
	readonly outpostReserve: number;
	/** Credits kept back after crowning a Starbase. */
	readonly starbaseReserve: number;
	/** Credits above the fuel cost demanded before burning vs holding. */
	readonly fuelBuffer: number;
	/** True: only pair-completing takeovers are ever worth the 2× price. */
	readonly takeoverPairOnly: boolean;
	/** Keep-back for a pair-completing takeover. */
	readonly takeoverPairReserve: number;
	/** Keep-back for an open-market (non-pair) takeover. */
	readonly takeoverOpenReserve: number;
	/** Credits kept back after winning an auction bid. */
	readonly bidReserve: number;
	/** Fraction of list price the AI will chase in an auction. */
	readonly bidValueRatio: number;
	/** Extra ceiling fraction for pair-completing / gate-synergy tiles. */
	readonly bidSynergyBonus: number;
}

export const AI_PROFILES: Readonly<Record<AiProfileId, AiProfileKnobs>> = {
	conservative: {
		buyReserve: 240,
		pairReserve: 90,
		galaxySpeculation: 120,
		outpostReserve: 200,
		starbaseReserve: 340,
		fuelBuffer: 120,
		takeoverPairOnly: true,
		takeoverPairReserve: 240,
		takeoverOpenReserve: Number.POSITIVE_INFINITY,
		bidReserve: 200,
		bidValueRatio: 0.85,
		bidSynergyBonus: 0.25,
	},
	aggressive: {
		buyReserve: 60,
		pairReserve: 25,
		galaxySpeculation: 0,
		outpostReserve: 60,
		starbaseReserve: 140,
		fuelBuffer: 0,
		takeoverPairOnly: false,
		takeoverPairReserve: 60,
		takeoverOpenReserve: 80,
		bidReserve: 40,
		bidValueRatio: 1.0,
		bidSynergyBonus: 0.1,
	},
};

/** User-facing profile copy (Setup screen + Flight Manual). */
export const AI_PROFILE_META: Readonly<
	Record<AiProfileId, { readonly label: string; readonly blurb: string }>
> = {
	conservative: {
		label: "CONSERVATIVE",
		blurb: "Deep cash reserves, pair discipline, keeps its Starbase crown until forced.",
	},
	aggressive: {
		label: "AGGRESSIVE",
		blurb: "Rapid expansion, takeover-happy when liquid, converts hardest assets first in debt.",
	},
};

/** Type guard for persisted/AI-profile values. */
export function isAiProfileId(value: unknown): value is AiProfileId {
	return value === "conservative" || value === "aggressive";
}

function knobsOf(state: GameState): AiProfileKnobs {
	const me = state.players[state.currentPlayerIndex];
	const profile: AiProfileId | null = me ? me.aiProfile : null;
	return AI_PROFILES[profile ?? "conservative"];
}

function current(state: GameState): Player {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new Error("AI decision requested with no active commander");
	return player;
}

/** True when the landed tile's color partner is already owned by `playerId`. */
function partnerOwnedBy(state: GameState, tile: number, playerId: number): boolean {
	const space = getSpace(tile);
	if (space.kind !== "property") return false;
	const partner = BOARD.find(
		(s) => s.kind === "property" && s.group === space.group && s.index !== tile,
	);
	if (!partner) return false;
	return state.ownership[partner.index]?.ownerId === playerId;
}

/** Unmortgaged Galaxies owned by `playerId` (drives the speculation premium). */
function galaxiesOwned(state: GameState, playerId: number): number {
	let count = 0;
	for (const [key, holding] of Object.entries(state.ownership)) {
		if (holding.ownerId !== playerId || holding.mortgaged) continue;
		if (getSpace(Number(key)).kind === "galaxy") count += 1;
	}
	return count;
}

/** Buy/Pass stance: reserves + pair completion + Galaxy speculation. */
function landingBuyOrPass(state: GameState, tile: number): AiAction {
	const me = current(state);
	const knobs = knobsOf(state);
	const space = getSpace(tile);
	if (space.kind !== "property" && space.kind !== "galaxy") {
		return { kind: "landing", choice: "pass" };
	}
	const completesPair = partnerOwnedBy(state, tile, me.id);
	let reserve = completesPair ? knobs.pairReserve : knobs.buyReserve;
	if (space.kind === "galaxy" && galaxiesOwned(state, me.id) === 0) {
		reserve += knobs.galaxySpeculation;
	}
	return {
		kind: "landing",
		choice: me.credits >= space.price + reserve ? "buy" : "pass",
	};
}

/** Upgrade stance: crown first when the reserve allows, then outposts, else done. */
function landingUpgrade(state: GameState, tile: number): AiAction {
	const me = current(state);
	const knobs = knobsOf(state);
	const opts = upgradeOptions(state, tile);
	if (!opts) return { kind: "landing", choice: "skipUpgrade" };
	if (opts.canStarbase && me.credits >= opts.starbaseCost + knobs.starbaseReserve) {
		return { kind: "landing", choice: "build", tier: "starbase" };
	}
	if (opts.canOutpost && me.credits >= opts.outpostCost + knobs.outpostReserve) {
		return { kind: "landing", choice: "build", tier: "outpost" };
	}
	return { kind: "landing", choice: "skipUpgrade" };
}

/** Hostile Takeover stance: pair completions above all; open bids only when liquid. */
function landingTakeover(state: GameState, tile: number): AiAction {
	const me = current(state);
	const knobs = knobsOf(state);
	const offer = takeoverOffer(state, tile);
	if (!offer) return { kind: "landing", choice: "declineTakeover" };
	const completesPair = partnerOwnedBy(state, tile, me.id);
	const reserve = completesPair ? knobs.takeoverPairReserve : knobs.takeoverOpenReserve;
	const worthIt = !knobs.takeoverPairOnly || completesPair;
	const liquid = me.credits - offer.amount >= reserve;
	return { kind: "landing", choice: worthIt && liquid ? "acceptTakeover" : "declineTakeover" };
}

/** Black Hole stance: free thrusters dominate; fuel only over the buffer; else hold. */
function blackHoleChoice(state: GameState): AiAction {
	const me = current(state);
	const knobs = knobsOf(state);
	if (me.escapeThrusters > 0) return { kind: "blackHole", choice: "thruster" };
	if (me.credits >= FUEL_COST_CR + knobs.fuelBuffer) return { kind: "blackHole", choice: "fuel" };
	return { kind: "blackHole", choice: "hold" };
}

/**
 * Auction stance for the cursor seat (M7): chase up to the profile ceiling —
 * cash reserve, value ratio, and a synergy premium for pair-completing or
 * gate-stacking tiles — and bid the minimum legal raise when the ceiling
 * clears it, otherwise drop. The final seat standing claims at the standing
 * price (or drops into the all-pass). Never bids above min(credits, list
 * price). Returns null when the cursor seat is not an AI pilot (the
 * controller yields to the human bidder instead).
 */
export function chooseAiAuctionAction(state: GameState): AiAction | null {
	const auction = state.auction;
	if (state.phase !== "awaitingAuction" || !auction) return null;
	const bidderId = auction.order[auction.cursor];
	if (bidderId === undefined) return null;
	const bidder = findPlayer(state.players, bidderId);
	if (bidder?.controller !== "ai" || bidder.bankrupt) return null;
	const knobs = AI_PROFILES[bidder.aiProfile ?? "conservative"];
	const space = getSpace(auction.tile);
	const price = space.kind === "property" || space.kind === "galaxy" ? space.price : 0;
	const synergy =
		(space.kind === "property" && partnerOwnedBy(state, auction.tile, bidder.id)) ||
		(space.kind === "galaxy" && galaxiesOwned(state, bidder.id) > 0);
	const valueCeiling = price * knobs.bidValueRatio + (synergy ? price * knobs.bidSynergyBonus : 0);
	const cashCeiling = bidder.credits - knobs.bidReserve;
	const maxBid = Math.min(price, Math.floor(valueCeiling), Math.max(0, cashCeiling));
	if (auction.order.length === 1) {
		const claimPrice = Math.max(auction.currentBid, auctionOpeningBid(price));
		return maxBid >= claimPrice
			? { kind: "auction", choice: "claim" }
			: { kind: "auction", choice: "drop" };
	}
	const minimum = auctionMinNextBid(auction);
	if (maxBid >= minimum) {
		return { kind: "auction", choice: "bid", amount: minimum };
	}
	return { kind: "auction", choice: "drop" };
}

interface LiquidationCandidate {
	readonly tile: number;
	readonly move: LiquidationMove;
	/** Lower rank liquidates first (profile-defined impact ordering). */
	readonly rank: number;
	/** Sector price — the tie-break magnitude (direction is profile-defined). */
	readonly price: number;
}

/**
 * Ranks the liquidatable assets of the current commander. Conservative sells
 * Outposts (solo sectors first) before ever touching the Starbase and mortgages
 * cheapest-solo first; aggressive converts the Starbase and the priciest sectors
 * first for maximum cash-per-action. Bankruptcy is only ever chosen when no
 * asset remains (the engine also rejects premature declarations).
 */
function liquidationCandidates(state: GameState): LiquidationCandidate[] {
	const me = current(state);
	const profile: AiProfileId = me.aiProfile ?? "conservative";
	const aggressive = profile === "aggressive";
	const candidates: LiquidationCandidate[] = [];
	for (const [key, holding] of Object.entries(state.ownership)) {
		if (holding.ownerId !== me.id) continue;
		const tile = Number(key);
		const space = getSpace(tile);
		const price = space.kind === "property" || space.kind === "galaxy" ? space.price : 0;
		const solo = !partnerOwnedBy(state, tile, me.id);
		if (holding.starbase) {
			candidates.push({
				tile,
				move: { kind: "sell", tile, tier: "starbase" },
				// Conservative keeps the crown until forced; aggressive sells it
				// first for the largest single refund.
				rank: aggressive ? 0 : holding.outposts > 0 ? 2 : 1,
				price,
			});
		}
		if (holding.outposts > 0 && space.kind === "property") {
			candidates.push({
				tile,
				move: { kind: "sell", tile, tier: "outpost" },
				rank: aggressive ? 1 : solo ? 0 : 1,
				price,
			});
		}
		if (!holding.mortgaged && holding.outposts === 0 && !holding.starbase) {
			if (space.kind === "property" || space.kind === "galaxy") {
				candidates.push({
					tile,
					move: { kind: "mortgage", tile },
					// Mortgaging is the last resort for conservative; aggressive
					// interleaves it with sells at a flat mid rank.
					rank: aggressive ? 2 : solo ? 3 : 4,
					price,
				});
			}
		}
	}
	const direction = aggressive ? -1 : 1;
	candidates.sort((a, b) => a.rank - b.rank || direction * (a.price - b.price) || a.tile - b.tile);
	return candidates;
}

/**
 * Picks the first ranked candidate, letting `rng` break exact ties (equal
 * rank + price) — the only place the injected roller influences outcomes.
 */
function liquidationMove(state: GameState, rng: () => number): LiquidationMove {
	const candidates = liquidationCandidates(state);
	const first = candidates[0];
	if (!first) return { kind: "bankrupt" };
	let tiedEnd = 1;
	while (tiedEnd < candidates.length) {
		const next = candidates[tiedEnd];
		if (!next || next.rank !== first.rank || next.price !== first.price) break;
		tiedEnd += 1;
	}
	if (tiedEnd === 1) return first.move;
	const pick = candidates[Math.floor(rng() * tiedEnd)];
	return pick ? pick.move : first.move;
}

/**
 * The AI pilot's next decision for `state`. Pure: reads only, mutates nothing.
 * `rng` is consumed only for liquidation tie-breaks. Throws on `gameOver`
 * (the view controller stops the loop before asking) and on unknown phases.
 */
export function chooseAiAction(state: GameState, rng: () => number): AiAction {
	switch (state.phase) {
		case "rolling":
			return state.lastRoll === null ? { kind: "roll" } : { kind: "endTurn" };
		case "awaitingBlackHoleChoice":
			return blackHoleChoice(state);
		case "awaitingCard":
			return { kind: "card" };
		case "awaitingLandingAction": {
			const prompt = pendingAction(state);
			if (prompt.kind === "buy") return landingBuyOrPass(state, prompt.tile);
			if (prompt.kind === "upgrade") return landingUpgrade(state, prompt.tile);
			if (prompt.kind === "takeover") return landingTakeover(state, prompt.tile);
			throw new Error(`unexpected landing prompt: ${prompt.kind}`);
		}
		case "awaitingLiquidation":
			return { kind: "liquidation", move: liquidationMove(state, rng) };
		case "awaitingAuction":
			// Auctions iterate every eligible bidder, not just the active seat —
			// the controller drives them through chooseAiAuctionAction instead.
			throw new Error("chooseAiAction: use chooseAiAuctionAction during an auction");
		case "gameOver":
			// A finished match is never a decision point (explicit for the
			// exhaustiveness lint; the view controller stops before asking).
			throw new Error("chooseAiAction called outside a decision phase (gameOver)");
		default:
			throw new Error(`chooseAiAction called outside a decision phase (${state.phase})`);
	}
}

/**
 * Applies one `AiAction` as exactly one engine transition and returns the
 * settled outcome. Landing settlement after a roll/escape, the card commit
 * after a draw, and the turn advance after a hold remain the caller's
 * responsibility (view: settleLanding/acknowledgeCard/holdOrbit; headless:
 * resolveLanding/commitPendingCard/endTurn) — mirroring the phase machine.
 */
export function applyAiAction(state: GameState, action: AiAction, rng: () => number): TurnOutcome {
	switch (action.kind) {
		case "roll":
			return rollDiceAndMove(state, rollTwoDice(rng));
		case "endTurn":
			return { state: endTurn(state), events: [] };
		case "card":
			return drawPendingCard(state, rng);
		case "blackHole":
			return resolveBlackHole(state, action.choice);
		case "landing": {
			switch (action.choice) {
				case "buy":
					return buy(state);
				case "pass":
					return pass(state);
				case "build":
					return build(state, action.tier ?? "outpost");
				case "skipUpgrade":
					return skipUpgrade(state);
				case "acceptTakeover":
					return acceptTakeover(state);
				case "declineTakeover":
					return declineTakeover(state);
			}
			break;
		}
		case "liquidation": {
			const move = action.move;
			if (move.kind === "sell") return sellStructure(state, move.tile, move.tier);
			if (move.kind === "mortgage") return mortgageProperty(state, move.tile);
			return declareBankruptcy(state);
		}
		case "auction": {
			const auction = state.auction;
			if (!auction) throw new Error("applyAiAction: auction action without an open auction");
			const bidderId = auction.order[auction.cursor];
			if (bidderId === undefined) throw new Error("applyAiAction: empty auction order");
			if (action.choice === "bid") return placeBid(state, bidderId, action.amount ?? 0);
			if (action.choice === "claim") return claimAuction(state, bidderId);
			return dropOut(state, bidderId);
		}
	}
	throw new Error(`unhandled AI action: ${action satisfies never}`);
}
