/**
 * Canonical economy calculations: ownership, rent, upgrades, and mortgages.
 *
 * Pure TypeScript — no Svelte, no DOM. Every rent figure, refund, mortgage
 * value, and buildability check in the app flows through this module so the
 * engine transitions, unit tests, and UI copy can never drift apart.
 *
 * Rent model (Milestone 2 spec):
 *   Planet/Moon — `rentTiers[level]`, doubled when the owner holds both
 *   properties of the color pair (System Bonus), where level is 0–3 for
 *   Outposts and 4 for a Starbase.
 *   Galaxy — toll scales with the total Galaxies the owner controls
 *   (1 = 25, 2 = 50, 3 = 100, 4 = 200).
 *   Mortgaged spaces collect nothing.
 */
import {
	BOARD,
	GALAXY_RENT_BY_COUNT,
	MAX_OUTPOSTS,
	MORTGAGE_RATE,
	OUTPOST_COST,
	RENT_ESCALATION_CAP,
	RENT_ESCALATION_START_ROUND,
	RENT_ESCALATION_STEP,
	SELL_REFUND_RATE,
	STARBASE_COST,
	spaceAt,
	TAKEOVER_MULTIPLIER,
	UNMORTGAGE_INTEREST,
} from "./board";
import type { GameState, PropertyGroupId } from "./types";

/** A fully explained rent figure for one landing, ready for log/UI copy. */
export interface RentQuote {
	/** Credits actually owed (0 when unowned, mortgaged, or not a fee space). */
	readonly amount: number;
	/** Ladder/toll value before the System Bonus doubling. */
	readonly base: number;
	/** True when the owner holds the full color pair (2× bonus applied). */
	readonly pairBonus: boolean;
	/** Building tier on the space: 0–3 Outposts, 4 Starbase, else 0. */
	readonly level: number;
	readonly mortgaged: boolean;
	/** Owning player id, or `null` when unowned. */
	readonly creditor: number | null;
	/**
	 * Solar Contraction multiplier already folded into `amount` (1 before the
	 * escalation round, growing +25%/round after, capped at 4×). The UI uses
	 * it to show why late-round tolls bite harder.
	 */
	readonly escalation: number;
}

const EMPTY_QUOTE: RentQuote = {
	amount: 0,
	base: 0,
	pairBonus: false,
	level: 0,
	mortgaged: false,
	creditor: null,
	escalation: 1,
};

/**
 * Solar Contraction: the rent multiplier in effect once the round counter
 * passes `RENT_ESCALATION_START_ROUND`. Pure function of the round counter —
 * deterministic, serializable, and identical for every toll on the board.
 */
export function rentEscalation(state: GameState): number {
	const extraRounds = state.turn - RENT_ESCALATION_START_ROUND;
	if (extraRounds < 1) return 1;
	const factor = 1 + extraRounds * RENT_ESCALATION_STEP;
	return Math.min(factor, RENT_ESCALATION_CAP);
}

/** Owner of a space, or `null` when unowned (out-of-range indices are inert). */
export function ownerOf(state: GameState, space: number): number | null {
	return state.ownership.owner[space] ?? null;
}

/** Building level on a space: 0 bare, 1–3 Outposts, 4 Starbase. */
export function buildingLevel(state: GameState, space: number): number {
	return state.ownership.buildings[space] ?? 0;
}

/** True when a space is mortgaged. */
export function isMortgaged(state: GameState, space: number): boolean {
	return state.ownership.mortgaged[space] ?? false;
}

/** Indices of the two planets/moons in a color group, in board order. */
function groupIndices(group: PropertyGroupId): readonly number[] {
	return BOARD.filter((space) => space.kind === "property" && space.group === group).map(
		(space) => space.index,
	);
}

/** True when `playerId` owns both planets/moons of a color group. */
export function ownsFullPair(state: GameState, playerId: number, group: PropertyGroupId): boolean {
	return groupIndices(group).every((index) => ownerOf(state, index) === playerId);
}

/** Total Galaxies (Warp Gates) a player controls — drives Galaxy tolls. */
export function galaxiesOwned(state: GameState, playerId: number): number {
	return BOARD.filter(
		(space) => space.kind === "galaxy" && ownerOf(state, space.index) === playerId,
	).length;
}

/**
 * The rent a landing on `space` owes, fully explained. This is the single
 * rent calculator for the engine, tests, and UI.
 */
export function computeRent(state: GameState, space: number): RentQuote {
	const spaceDef = spaceAt(space);
	const creditor = ownerOf(state, space);
	if (creditor === null) return EMPTY_QUOTE;

	const mortgaged = isMortgaged(state, space);
	const escalation = rentEscalation(state);

	if (spaceDef.kind === "property") {
		const level = buildingLevel(state, space);
		const base = spaceDef.rentTiers[level] ?? 0;
		const pairBonus = ownsFullPair(state, creditor, spaceDef.group);
		const amount = mortgaged ? 0 : Math.round(base * (pairBonus ? 2 : 1) * escalation);
		return { amount, base, pairBonus, level, mortgaged, creditor, escalation };
	}

	if (spaceDef.kind === "galaxy") {
		const base = GALAXY_RENT_BY_COUNT[Math.min(galaxiesOwned(state, creditor), 4)] ?? 0;
		const amount = mortgaged ? 0 : Math.round(base * escalation);
		return { amount, base, pairBonus: false, level: 0, mortgaged, creditor, escalation };
	}

	return { ...EMPTY_QUOTE, escalation };
}

/**
 * True when `playerId` may build on `space` right now: an owned, unmortgaged
 * Planet/Moon with headroom below a Starbase — Outposts up to 3, Starbase
 * only with the full color pair already standing on 3 Outposts.
 */
export function canBuildOn(state: GameState, playerId: number, space: number): boolean {
	const spaceDef = spaceAt(space);
	if (spaceDef.kind !== "property") return false;
	if (ownerOf(state, space) !== playerId) return false;
	if (isMortgaged(state, space)) return false;
	const level = buildingLevel(state, space);
	if (level >= 4) return false;
	if (level < MAX_OUTPOSTS) return true;
	return ownsFullPair(state, playerId, spaceDef.group);
}

/** Refund (50%) for selling one building of the given kind. */
export function sellRefund(kind: "outpost" | "starbase"): number {
	return Math.floor((kind === "outpost" ? OUTPOST_COST : STARBASE_COST) * SELL_REFUND_RATE);
}

/** Credits raised by mortgaging a property (50% of its price). */
export function mortgageValue(price: number): number {
	return Math.floor(price * MORTGAGE_RATE);
}

/** Credits required to lift a mortgage: principal plus 10% interest. */
export function unmortgageCost(price: number): number {
	const principal = mortgageValue(price);
	return principal + Math.floor(principal * UNMORTGAGE_INTEREST);
}

/** Cost of the next build step on a space, or `null` when nothing is buildable. */
export function nextBuildCost(state: GameState, playerId: number, space: number): number | null {
	if (!canBuildOn(state, playerId, space)) return null;
	return buildingLevel(state, space) >= MAX_OUTPOSTS ? STARBASE_COST : OUTPOST_COST;
}

/**
 * Outposts a player owns: levels 1–3 count directly, and a Starbase counts
 * as 3 Outposts (it was raised over three). Drives Solar Flare, Solar
 * Collectors, and any future per-Outpost rule from one canonical source.
 */
export function outpostsOwned(state: GameState, playerId: number): number {
	let total = 0;
	for (const space of BOARD) {
		if (space.kind !== "property") continue;
		if (ownerOf(state, space.index) !== playerId) continue;
		const level = buildingLevel(state, space.index);
		total += level === 4 ? MAX_OUTPOSTS : level;
	}
	return total;
}

/**
 * Net worth — credits plus holdings: unmortgaged spaces at list price,
 * mortgaged spaces at their loan value, buildings at construction cost.
 * The Turn Limit modifier settles matches on this figure.
 */
export function netWorth(state: GameState, playerId: number): number {
	const player = state.players.find((candidate) => candidate.id === playerId);
	let worth = player?.credits ?? 0;
	for (const space of BOARD) {
		if (space.kind !== "property" && space.kind !== "galaxy") continue;
		if (ownerOf(state, space.index) !== playerId) continue;
		worth += isMortgaged(state, space.index) ? mortgageValue(space.price) : space.price;
		const level = buildingLevel(state, space.index);
		if (level === 4) worth += STARBASE_COST;
		else worth += level * OUTPOST_COST;
	}
	return worth;
}

/** Hostile Takeover buyout: this multiple of the planet's list price. */
export function takeoverPrice(listPrice: number): number {
	return listPrice * TAKEOVER_MULTIPLIER;
}
