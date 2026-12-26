import { spaceAt } from "./board";
import type { GameState, PropertyState, PropertyTier, Space } from "./types";
import {
	MORTGAGE_FRACTION,
	OUTPOST_COST_FRACTION,
	SELL_BACK_FRACTION,
	STARBASE_COST_FRACTION,
} from "./types";
import { galaxyCount, pairPartner } from "./valuation";

export { galaxyCount, pairPartner } from "./valuation";

export function isPriced(space: Space): space is Extract<Space, { kind: "property" | "galaxy" }> {
	return space.kind === "property" || space.kind === "galaxy";
}

/** True when both properties of `space`'s pair are owned (unmortgaged) by `playerId`. */
export function ownsFullPair(state: GameState, playerId: number, space: Space): boolean {
	if (space.kind !== "property") return false;
	const partnerIndex = pairPartner(space);
	if (partnerIndex === undefined) return false;
	const mine = state.properties[space.index];
	const partner = state.properties[partnerIndex];
	return (
		mine?.ownerId === playerId &&
		!mine.mortgaged &&
		partner?.ownerId === playerId &&
		!partner.mortgaged
	);
}

export function propertyAt(state: GameState, index: number): PropertyState | undefined {
	return state.properties[index];
}

/**
 * Late-round rent escalation (standard matches, all modifiers OFF).
 * Earth Mission Grants would otherwise out-earn early rent forever, so
 * rent scales transparently once a match runs long: ×1 through round 5,
 * then +1.0 every 3 rounds, capped at ×8 from round 26 onward. This is
 * a documented game rule (see Help), not a hidden turn cap — matches
 * still end only by elimination.
 */
export function rentMultiplier(state: GameState): number {
	if (state.round <= 5) return 1;
	return Math.min(8, 1 + Math.floor((state.round - 5) / 3));
}

/** Rent owed when `debtorId` lands on `spaceIndex`. 0 if unowned/mortgaged/not priced. */
export function calculateRent(state: GameState, spaceIndex: number): number {
	const space = spaceAt(spaceIndex);
	const prop = state.properties[spaceIndex];
	if (!prop || prop.mortgaged) return 0;
	let base: number;
	if (space.kind === "property") {
		base = space.rentTiers[prop.tier] ?? 0;
		if (ownsFullPair(state, prop.ownerId, space)) base *= 2;
	} else if (space.kind === "galaxy") {
		// Indexed by the full unmortgaged Galaxy count (1–4): the 4th Galaxy
		// pays its own top tier, not the 3-Galaxy rate.
		base = space.rentByCount[galaxyCount(state, prop.ownerId)] ?? 0;
	} else {
		return 0;
	}
	return Math.round(base * rentMultiplier(state));
}

/** Cost to raise a priced property from `currentTier` to the next tier, or null. */
export function upgradeCost(space: Space, currentTier: PropertyTier): number | null {
	if (space.kind !== "property" || currentTier >= 4) return null;
	const fraction = currentTier === 3 ? STARBASE_COST_FRACTION : OUTPOST_COST_FRACTION;
	return Math.round(space.price * fraction);
}

/** Value returned when selling a development of `tier` (tier 0 → 0). */
export function sellBackValue(space: Space, tier: PropertyTier): number {
	if (tier === 0 || space.kind !== "property") return 0;
	const buildCost = upgradeCost(space, (tier - 1) as PropertyTier) ?? 0;
	return Math.round(buildCost * SELL_BACK_FRACTION);
}

export function mortgageValue(space: Space): number | null {
	return isPriced(space) ? Math.round(space.price * MORTGAGE_FRACTION) : null;
}
