import { BOARD, spaceAt } from "./board";
import type { GameState, PropertySpace, Space } from "./types";

/** Rent by total Galaxies owned (1-4). */
export const GALAXY_RENT: readonly number[] = [25, 50, 100, 200];

export function isPurchasable(space: Space): space is PropertySpace | (Space & { kind: "galaxy" }) {
	return space.kind === "property" || space.kind === "galaxy";
}

/** The two space indices sharing a property's color pair (derived from BOARD). */
export function pairIndices(spaceIndex: number): number[] {
	const space = spaceAt(spaceIndex);
	if (space.kind !== "property") return [spaceIndex];
	return BOARD.filter((s) => s.kind === "property" && s.group === space.group).map((s) => s.index);
}

export function ownsColorPair(state: GameState, ownerId: string, spaceIndex: number): boolean {
	const space = spaceAt(spaceIndex);
	if (space.kind !== "property") return false;
	return pairIndices(spaceIndex).every((idx) => state.ownership[idx]?.ownerId === ownerId);
}

export function galaxiesOwned(state: GameState, ownerId: string): number {
	return countGalaxies(state, ownerId);
}

export function countGalaxies(state: GameState, ownerId: string): number {
	let count = 0;
	for (const [key, ownership] of Object.entries(state.ownership)) {
		if (ownership.ownerId === ownerId && spaceAt(Number(key)).kind === "galaxy") count += 1;
	}
	return count;
}

/**
 * Late-round rent escalation (transparent, UI-documented): from
 * RENT_ESCALATION_START_ROUND onward, rent grows by
 * RENT_ESCALATION_PER_ROUND per round, capped at RENT_ESCALATION_CAP.
 * This counters Mission Grant inflation so standard matches (all Speed
 * Modifiers OFF) still end by elimination without a hidden round cap.
 * Round 1 rent is exactly the printed schedule.
 */
export const RENT_ESCALATION_START_ROUND = 6;
export const RENT_ESCALATION_PER_ROUND = 0.1;
export const RENT_ESCALATION_CAP = 6;

export function rentMultiplier(round: number): number {
	const extra = Math.max(0, round - RENT_ESCALATION_START_ROUND + 1);
	return Math.min(RENT_ESCALATION_CAP, 1 + extra * RENT_ESCALATION_PER_ROUND);
}

/**
 * Canonical rent for a space. Returns 0 when unowned or mortgaged.
 * Galaxies scale by total galaxies owned. Property level 0 uses base,
 * or the 2x System Bonus when the owner holds the full color pair.
 * Upgraded tiers are absolute (no extra pair doubling).
 * The printed schedule is scaled by rentMultiplier(state.round).
 */
export function calculateRent(state: GameState, spaceIndex: number): number {
	const ownership = state.ownership[spaceIndex];
	if (!ownership || ownership.mortgaged) return 0;
	const space = spaceAt(spaceIndex);
	let rent: number;
	if (space.kind === "galaxy") {
		const n = countGalaxies(state, ownership.ownerId);
		rent = GALAXY_RENT[Math.min(Math.max(n - 1, 0), GALAXY_RENT.length - 1)] ?? 0;
	} else if (space.kind !== "property") {
		return 0;
	} else {
		switch (ownership.upgradeLevel) {
			case 0:
				rent = ownsColorPair(state, ownership.ownerId, spaceIndex)
					? space.rentTiers.systemBonus
					: space.rentTiers.base;
				break;
			case 1:
			case 2:
			case 3:
				rent = space.rentTiers.outposts[ownership.upgradeLevel - 1] ?? 0;
				break;
			case 4:
				rent = space.rentTiers.starbase;
				break;
			default:
				rent = 0;
		}
	}
	return Math.floor(rent * rentMultiplier(state.round));
}

/** Every upgrade tier (Outpost 1-3 and Starbase 4) costs rentTiers.base. */
export function upgradeCost(spaceIndex: number): number {
	const space = spaceAt(spaceIndex);
	if (space.kind !== "property") throw new RangeError(`Space ${spaceIndex} is not a property`);
	return space.rentTiers.base;
}

/** Sell-back value: 50% of the tier's build cost. */
export function sellValue(spaceIndex: number): number {
	return Math.floor(upgradeCost(spaceIndex) / 2);
}

/** Mortgage value: 50% of price. */
export function mortgageValue(spaceIndex: number): number {
	const space = spaceAt(spaceIndex);
	if (!isPurchasable(space)) throw new RangeError(`Space ${spaceIndex} is not purchasable`);
	return Math.floor(space.price / 2);
}

/**
 * Next buildable tier for the owner, or null. Properties only; galaxies
 * never upgrade. Tier 4 (Starbase) requires the full color pair.
 */
export function nextUpgradeLevel(state: GameState, spaceIndex: number): 1 | 2 | 3 | 4 | null {
	const space = spaceAt(spaceIndex);
	if (space.kind !== "property") return null;
	const ownership = state.ownership[spaceIndex];
	if (!ownership || ownership.mortgaged || ownership.upgradeLevel >= 4) return null;
	const next = ownership.upgradeLevel + 1;
	if (next === 4 && !ownsColorPair(state, ownership.ownerId, spaceIndex)) return null;
	return next as 1 | 2 | 3 | 4;
}

/** Net worth: credits + full price of owned spaces (mortgaged: half, floored).
 *  Upgrade value is deliberately excluded — this is the Turn Limit tie-break. */
export function netWorth(state: GameState, playerId: string): number {
	const player = state.players.find((p) => p.id === playerId);
	let total = player?.credits ?? 0;
	for (const [key, ownership] of Object.entries(state.ownership)) {
		if (ownership.ownerId !== playerId) continue;
		const space = spaceAt(Number(key));
		if (!isPurchasable(space)) continue;
		total += ownership.mortgaged ? Math.floor(space.price / 2) : space.price;
	}
	return total;
}

export function tierName(level: number): string {
	return level === 4 ? "Starbase" : `Outpost ${level}`;
}
