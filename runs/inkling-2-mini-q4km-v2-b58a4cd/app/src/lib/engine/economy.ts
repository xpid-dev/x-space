/**
 * Space Monopoly — economy rules (Milestone 2).
 *
 * Pure helpers for property ownership, rent scaling, upgrade costs, and
 * liquidation values. No Svelte/DOM imports — every calculation that a UI
 * surface or an engine transition needs is derived here, so the numbers in
 * the UI stay exactly in sync with the engine's rules.
 */
import { PROPERTY_GROUPS, SPACES } from "./board";
import type { GameState, PropertySpace, PropertyState, Space } from "./types";

/** Maximum Outposts buildable on one property. */
export const MAX_OUTPOSTS = 3;

/** Cost of an Outpost as a fraction of the property price. */
export const OUTPOST_COST_RATIO = 0.4;

/** Price of the Starbase (tier 4) as a fraction of the property price. */
export const STARBASE_COST_RATIO = 1.0;

/** Fraction of the cost / price recoverable by selling or mortgaging. */
export const LIQUIDATION_RATIO = 0.5;

/** Price of acquiring a Galaxy (unowned warp gate). */
export const GALAXY_PRICE = 200;

/** Purchasable spaces are properties and galaxies. */
export const isPurchasable = (space: Space): boolean =>
	space.kind === "property" || space.kind === "galaxy";

/** Price of the space (galaxies use the flat galaxy price). */
export const purchasePrice = (space: Space): number => {
	if (space.kind === "property") return space.price;
	if (space.kind === "galaxy") return GALAXY_PRICE;
	return 0;
};

/** Round to the nearest 5 credits (whole credits, no fractions). */
const round5 = (n: number): number => Math.max(5, Math.round(n / 5) * 5);

/** Outpost cost for a given property. */
export const outpostCost = (space: PropertySpace): number =>
	round5(space.price * OUTPOST_COST_RATIO);

/** Starbase cost for a given property (builds only on a full pair at 3+ outposts). */
export const starbaseCost = (space: PropertySpace): number =>
	round5(space.price * STARBASE_COST_RATIO);

/** Liquidation value of a single outpost on this property. */
export const outpostValue = (space: PropertySpace): number =>
	Math.floor(outpostCost(space) * LIQUIDATION_RATIO);

/** Liquidation value of a Starbase on this property. */
export const starbaseValue = (space: PropertySpace): number =>
	Math.floor(starbaseCost(space) * LIQUIDATION_RATIO);

/** Mortgage proceeds for a property (50% of the price, released to unowned). */
export const mortgageValue = (space: PropertySpace): number =>
	Math.floor(space.price * LIQUIDATION_RATIO);

/** Total credits of all galaxies owned by `playerId` (drives galaxy rent). */
export function countOwnedGalaxies(state: GameState, playerId: number): number {
	let count = 0;
	for (const space of SPACES) {
		if (space.kind !== "galaxy") continue;
		if (state.properties[space.id]?.ownerId === playerId) count += 1;
	}
	return count;
}

/** Whether `playerId` owns every property in the given color pair. */
export function ownsFullPair(state: GameState, playerId: number, group: string): boolean {
	const members = PROPERTY_GROUPS[group] ?? [];
	if (members.length === 0) return false;
	return members.every((id) => state.properties[id]?.ownerId === playerId);
}

/** Effective rent tier for the given property record. */
export const rentTier = (rec: PropertyState): 0 | 1 | 2 | 3 => {
	if (rec.starbase) return 3;
	if (rec.outposts === 0) return 0;
	if (rec.outposts === 1) return 1;
	return 2;
};

// ── Late-round rent escalation ─────────────────────────────────────────────
//
// Grants (+200 per Earth pass) and fixed rents are designed to converge
// naturally within 20-40 rounds, but nothing stops a stalled match from
// drifting: rich players hoard credits and capped rents become trivial.
// To keep standard matches winnable, rents step up as the match grows old.
// The curve is transparent and documented in the Help screen — it is not a
// silent round cap or an auto-toggled modifier.
//
//   Rounds 1-20   : rent ×1.00
//   Rounds 21-30  : rent ×1.50
//   Rounds 31-40  : rent ×2.25
//   Rounds 41+    : rent ×3.25

/** Rent multiplier for the given round number. */
export function rentScaleForRound(roundNumber: number): number {
	if (roundNumber >= 41) return 3.25;
	if (roundNumber >= 31) return 2.25;
	if (roundNumber >= 21) return 1.5;
	return 1;
}

/** Human-readable label for the current round's escalation curve step. */
export function rentEscalationLabel(roundNumber: number): string {
	const scale = rentScaleForRound(roundNumber);
	return scale === 1 ? "Base rent" : `Late-round rent ×${scale}`;
}

/**
 * Rent owed when landing on `space` whose owner differs from `payerId`.
 *
 * Planets/Moons: tier rent (base / outpost / heavy outposts / starbase),
 * doubled when the owner holds the full color pair.
 * Galaxies: rent scales with the owner's total Galaxy holdings (1..4).
 * In late rounds (21+), the result is multiplied by the escalation curve.
 */
export function computeRent(state: GameState, space: Space, ownerId: number): number {
	const scale = rentScaleForRound(state.roundNumber);
	if (scale === 1) {
		return computeBaseRent(state, space, ownerId);
	}
	return Math.round(computeBaseRent(state, space, ownerId) * scale);
}

/** Unscaled rent — the curve below applies the Late-Round escalation. */
function computeBaseRent(state: GameState, space: Space, ownerId: number): number {
	if (space.kind === "galaxy") {
		const count = countOwnedGalaxies(state, ownerId);
		if (count < 1 || count > 4) return 0;
		return space.rentByOwnership[count - 1];
	}
	if (space.kind !== "property") return 0;
	const rec = state.properties[space.id];
	if (!rec || rec.ownerId !== ownerId) return 0;
	const tier = rentTier(rec);
	const base = space.rent[tier];
	const pair = ownsFullPair(state, ownerId, space.group);
	return pair ? base * 2 : base;
}

/** Can the given property be upgraded further right now? */
export function canBuildOutpost(rec: PropertyState): boolean {
	return rec.outposts < MAX_OUTPOSTS && !rec.starbase;
}

/** Starbase requires 3 outposts and a full color pair. */
export function canBuildStarbase(
	state: GameState,
	space: PropertySpace,
	rec: PropertyState,
): boolean {
	return (
		!rec.starbase &&
		rec.outposts >= MAX_OUTPOSTS &&
		ownsFullPair(state, rec.ownerId ?? -1, space.group)
	);
}

/** True when the player owns this space and could still do something with it. */

// ── Net worth & full-ownership bookkeeping (Milestone 3) ─────────────────────

/** Number of upgrades (outposts + starbase) the given player owns across all spaces. */
export function countPlayerOutposts(state: GameState, playerId: number): number {
	let count = 0;
	for (const space of SPACES) {
		if (space.kind !== "property") continue;
		const rec = state.properties[space.id];
		if (rec && rec.ownerId === playerId) count += rec.outposts;
	}
	return count;
}

/** Number of starbases the given player owns. */
export function countPlayerStarbases(state: GameState, playerId: number): number {
	let count = 0;
	for (const space of SPACES) {
		if (space.kind !== "property") continue;
		const rec = state.properties[space.id];
		if (rec && rec.ownerId === playerId && rec.starbase) count += 1;
	}
	return count;
}

/** Number of properties (Planets/Moons) the given player owns. */
export function countPlayerProperties(state: GameState, playerId: number): number {
	let count = 0;
	for (const space of SPACES) {
		if (space.kind !== "property") continue;
		const rec = state.properties[space.id];
		if (rec && rec.ownerId === playerId) count += 1;
	}
	return count;
}

/**
 * Net worth for Turn Limit victory resolution: credits plus the base price of
 * every Planet/Moon the player owns, plus the flat Galaxy price of every Warp
 * Gate held. Bankrupt players hold nothing and are worth 0.
 */
export function playerNetWorth(state: GameState, playerId: number): number {
	const player = state.players[playerId];
	if (!player || player.bankrupt) return 0;
	let value = player.credits;
	for (const space of SPACES) {
		if (space.kind !== "property" && space.kind !== "galaxy") continue;
		const rec = state.properties[space.id];
		if (!rec || rec.ownerId !== playerId) continue;
		if (space.kind === "galaxy") value += GALAXY_PRICE;
		else value += space.price;
	}
	return value;
}
