import { FUEL_ESCAPE_COST, getSpace } from "./board";
import { getCardDefinition } from "./cards";
import { galaxyCount, nextUpgrade, ownsPair, pairIndices, upgradeCost } from "./economy";
import type { AiProfile, GameState, PlayerId, PropertySpace } from "./types";

/**
 * Pure, deterministic AI decision engine. Zero Svelte/DOM/localStorage
 * imports: `chooseAiAction` only reads state and returns an action the
 * view layer maps onto existing engine transitions. It never mutates
 * state and never calls Math.random — the injected `rng` is used solely
 * to break exact score ties (liquidation candidates at equal price).
 */

export interface AiProfileDefinition {
	id: AiProfile;
	label: string;
	description: string;
	/** Credits kept unspent after a buy/build; spending below this is refused. */
	reserve: number;
	/** Paying fuel requires `FUEL_ESCAPE_COST + fuelReserve` in hand. */
	fuelReserve: number;
	/** Minimum buy score (see buyScore) for a purchase to be worth it. */
	buyThreshold: number;
	/** How lopsided (received − given, in credits) a trade may be before rejection. */
	tradeTolerance: number;
}

export const AI_PROFILES: Record<AiProfile, AiProfileDefinition> = {
	conservative: {
		id: "conservative",
		label: "Conservative",
		description:
			"Hoards a 400 CR reserve. Buys mainly to complete color pairs or build Galaxy collections, and spends Escape Thrusters as soon as fuel is a real threat.",
		reserve: 400,
		fuelReserve: 400,
		buyThreshold: 100,
		tradeTolerance: 0,
	},
	aggressive: {
		id: "aggressive",
		label: "Aggressive",
		description:
			"Runs a lean 150 CR reserve. Buys singletons and early Galaxies, builds paired properties at half reserve, and trades Escape Thrusters only when fuel would otherwise be spent.",
		reserve: 150,
		fuelReserve: 150,
		buyThreshold: 40,
		tradeTolerance: 50,
	},
};

export { AI_PROFILE_IDS } from "./players";

const BUY_PAIR_COMPLETION = 150;
const BUY_SINGLETON = 50;
const BUY_GALAXY_BASE = 60;
const BUY_GALAXY_PER_OWNED = 40;
const BUY_RENT_BONUS_PER_CREDIT = 2;
const BUY_RENT_BONUS_CAP = 30;
const TAKEOVER_VALUE_FRACTION = 0.6;

export type AiAction =
	| { type: "roll" }
	| { type: "end-turn" }
	| { type: "auction-bid"; amount: number }
	| { type: "auction-drop" }
	| { type: "buy" }
	| { type: "pass" }
	| { type: "build" }
	| { type: "skip" }
	| { type: "dismiss-card" }
	| { type: "takeover" }
	| { type: "pass-takeover" }
	| { type: "use-thrusters" }
	| { type: "pay-fuel" }
	| { type: "sell-upgrade"; index: number }
	| { type: "mortgage"; index: number }
	| { type: "bankrupt" };

function profileFor(state: GameState): AiProfileDefinition {
	const player = state.players[state.currentPlayerIndex];
	// Direct callers on a human seat fall back to the cautious default;
	// the view controller only ever consults AI seats.
	return AI_PROFILES[player?.aiProfile ?? "conservative"];
}

function profileForPlayer(state: GameState, playerId: PlayerId): AiProfileDefinition {
	const player = state.players.find((p) => p.id === playerId);
	return AI_PROFILES[player?.aiProfile ?? "conservative"];
}

/** The seat whose decision the current pending action asks for (auction bidder, else lander). */
export function pendingActorId(state: GameState): PlayerId | null {
	const pending = state.pendingAction;
	if (pending?.type === "auction") return pending.currentBidderId;
	return pending ? pending.playerId : null;
}

function hasEscapeThrusters(state: GameState, playerId: PlayerId): boolean {
	return (state.heldCards[playerId] ?? []).some(
		(id) => getCardDefinition(id).effect.kind === "keep",
	);
}

function completesPair(state: GameState, space: PropertySpace, buyerId: PlayerId): boolean {
	const mate = pairIndices(space).find((idx) => idx !== space.index);
	if (mate === undefined) return false;
	const owned = state.ownership[mate];
	return owned !== undefined && owned.ownerId === buyerId && !owned.mortgaged;
}

export function buyScore(
	state: GameState,
	space: PropertySpace | { kind: "galaxy"; price: number; rentTiers: number[] },
	buyerId: PlayerId,
): number {
	if (space.kind === "galaxy") {
		return BUY_GALAXY_BASE + BUY_GALAXY_PER_OWNED * galaxyCount(state, buyerId);
	}
	let score = 0;
	if (completesPair(state, space, buyerId)) score += BUY_PAIR_COMPLETION;
	else if (
		pairIndices(space).some((idx) => {
			const owned = state.ownership[idx];
			return owned !== undefined && owned.ownerId === buyerId && !owned.mortgaged;
		})
	)
		score += BUY_SINGLETON;
	// Second member of the pair is still unowned: potential, not a pair yet.
	const mate = pairIndices(space).find((idx) => idx !== space.index);
	if (mate !== undefined && !state.ownership[mate]) score += BUY_SINGLETON;
	return (
		score + Math.min(BUY_RENT_BONUS_CAP, (space.rentTiers[0] ?? 0) * BUY_RENT_BONUS_PER_CREDIT)
	);
}

function decideAuction(state: GameState, profile: AiProfileDefinition): AiAction {
	const pending = state.pendingAction;
	if (pending?.type !== "auction") return { type: "auction-drop" };
	const space = getSpace(pending.index);
	if (space.kind !== "property" && space.kind !== "galaxy") return { type: "auction-drop" };
	const bidder = state.players.find((p) => p.id === pending.currentBidderId);
	if (!bidder || bidder.bankrupt) return { type: "auction-drop" };
	const nextMin =
		pending.currentBid === 0 ? pending.openingBid : pending.currentBid + pending.increment;
	// Never bid above cash, above the list price, or below reserve; value
	// the asset at list price (buyScore) like a buy decision.
	if (nextMin > bidder.credits || nextMin > space.price) return { type: "auction-drop" };
	if (bidder.credits - nextMin < profile.reserve) return { type: "auction-drop" };
	return buyScore(state, space, bidder.id) >= profile.buyThreshold
		? { type: "auction-bid", amount: nextMin }
		: { type: "auction-drop" };
}

function decideBuy(state: GameState, profile: AiProfileDefinition): AiAction {
	const pending = state.pendingAction;
	if (pending?.type !== "buy") return { type: "pass" };
	const space = getSpace(pending.index);
	if (space.kind !== "property" && space.kind !== "galaxy") return { type: "pass" };
	const player = state.players[pending.playerId];
	if (!player || player.credits < space.price) return { type: "pass" };
	if (player.credits - space.price < profile.reserve) return { type: "pass" };
	// A conservative pilot will not park a singleton without the cash to
	// finish the pair and still keep its reserve — a lone property is a
	// rent magnet, not an asset.
	if (
		profile.id === "conservative" &&
		space.kind === "property" &&
		!completesPair(state, space, player.id) &&
		player.credits - space.price < profile.reserve + space.price
	) {
		return { type: "pass" };
	}
	return buyScore(state, space, player.id) >= profile.buyThreshold
		? { type: "buy" }
		: { type: "pass" };
}

function decideUpgrade(state: GameState, profile: AiProfileDefinition): AiAction {
	const pending = state.pendingAction;
	if (pending?.type !== "upgrade") return { type: "skip" };
	const space = getSpace(pending.index);
	const ownership = state.ownership[pending.index];
	const player = state.players[pending.playerId];
	if (space.kind !== "property" || !ownership || !player) return { type: "skip" };
	const tier = nextUpgrade(state, space, ownership);
	if (tier === null) return { type: "skip" };
	const cost = upgradeCost(space);
	if (player.credits < cost) return { type: "skip" };
	// Starbases and builds on a completed pair double rent, so the
	// aggressive pilot spends down to half reserve for those.
	const highValue = tier === "starbase" || ownsPair(state, space);
	const reserve = highValue && profile.id === "aggressive" ? profile.reserve / 2 : profile.reserve;
	return player.credits - cost >= reserve ? { type: "build" } : { type: "skip" };
}

function decideBlackHole(state: GameState, profile: AiProfileDefinition): AiAction {
	const player = state.players[state.currentPlayerIndex];
	if (!player) return { type: "roll" };
	const wouldPayFuel = player.credits >= FUEL_ESCAPE_COST + profile.fuelReserve;
	if (hasEscapeThrusters(state, player.id) && player.blackHoleTurns >= 1) {
		// Conservative pilots spend thrusters the moment fuel becomes a
		// plausible alternative; aggressive ones only when they would
		// actually pay fuel, preserving the free escape for worse traps.
		if (profile.id === "conservative" || wouldPayFuel) return { type: "use-thrusters" };
	}
	if (wouldPayFuel) return { type: "pay-fuel" };
	return { type: "roll" };
}

function decideTakeover(state: GameState, profile: AiProfileDefinition): AiAction {
	const pending = state.pendingAction;
	if (pending?.type !== "takeover") return { type: "pass-takeover" };
	const space = getSpace(pending.index);
	const player = state.players[pending.playerId];
	if (space.kind !== "property" || !player || player.credits < pending.amount) {
		return { type: "pass-takeover" };
	}
	if (player.credits - pending.amount < profile.reserve) return { type: "pass-takeover" };
	if (completesPair(state, space, player.id)) return { type: "takeover" };
	// Aggressive pilots also buy out mid-value properties when the
	// buyout is cheap relative to their bankroll.
	if (profile.id === "aggressive" && pending.amount <= TAKEOVER_VALUE_FRACTION * player.credits) {
		return { type: "takeover" };
	}
	return { type: "pass-takeover" };
}

/** Lowest-price candidate wins; exact price ties are broken by the injected rng. */
function pickLowestPrice(
	candidates: { index: number; price: number }[],
	rng: () => number,
): { index: number; price: number } | undefined {
	if (candidates.length === 0) return undefined;
	const minPrice = Math.min(...candidates.map((c) => c.price));
	const tied = candidates.filter((c) => c.price === minPrice);
	if (tied.length === 1) return tied[0];
	return tied[Math.floor(rng() * tied.length) % tied.length];
}

function decideLiquidation(state: GameState, rng: () => number): AiAction {
	const pending = state.pendingAction;
	if (pending?.type !== "liquidation") return { type: "bankrupt" };
	// Sell built tiers first — mortgaging an upgraded property is illegal,
	// and a refund is the lowest-impact cash source.
	const sellable: { index: number; price: number }[] = [];
	for (const [key, ownership] of Object.entries(state.ownership)) {
		if (!ownership || ownership.ownerId !== pending.playerId) continue;
		const space = getSpace(Number(key));
		if (space.kind === "property" && (ownership.starbase || ownership.outposts > 0)) {
			sellable.push({ index: Number(key), price: space.price });
		}
	}
	const sell = pickLowestPrice(sellable, rng);
	if (sell) return { type: "sell-upgrade", index: sell.index };
	const mortgageable: { index: number; price: number }[] = [];
	for (const [key, ownership] of Object.entries(state.ownership)) {
		if (!ownership || ownership.ownerId !== pending.playerId) continue;
		const space = getSpace(Number(key));
		if (
			(space.kind === "property" || space.kind === "galaxy") &&
			!ownership.mortgaged &&
			!ownership.starbase &&
			ownership.outposts === 0
		) {
			mortgageable.push({ index: Number(key), price: space.price });
		}
	}
	const mortgage = pickLowestPrice(mortgageable, rng);
	if (mortgage) return { type: "mortgage", index: mortgage.index };
	return { type: "bankrupt" };
}

/**
 * Choose the next action for the current player. Precedence is fixed so
 * every call maps onto exactly one legal engine transition:
 * pending decision → Black Hole escape (unrolled only) → roll → end turn.
 */
export function chooseAiAction(state: GameState, rng: () => number): AiAction {
	if (state.winnerId !== null) return { type: "end-turn" };
	const pending = state.pendingAction;
	if (pending) {
		if (pending.type === "auction") {
			return decideAuction(state, profileForPlayer(state, pending.currentBidderId));
		}
		const profile = profileFor(state);
		switch (pending.type) {
			case "buy":
				return decideBuy(state, profile);
			case "upgrade":
				return decideUpgrade(state, profile);
			case "card":
				return { type: "dismiss-card" };
			case "takeover":
				return decideTakeover(state, profile);
			case "liquidation":
				return decideLiquidation(state, rng);
		}
	}
	const profile = profileFor(state);
	const player = state.players[state.currentPlayerIndex];
	if (player?.inBlackHole && !state.hasRolled) return decideBlackHole(state, profile);
	if (!state.hasRolled) return { type: "roll" };
	return { type: "end-turn" };
}
