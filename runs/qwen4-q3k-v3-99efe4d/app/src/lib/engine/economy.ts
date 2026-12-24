import { BOARD, getSpace } from "./board";
import {
	BOARD_SIZE,
	OUTPOST_MAX,
	type Ownership,
	type PropertySpace,
	type UpgradeLevel,
} from "./types";

/**
 * Canonical economy math — the single source of truth for pricing, rent
 * multipliers, and upgrade limits. The store and UI must call these helpers
 * instead of re-deriving any formula. Pure TypeScript: no Svelte, no DOM.
 */

/** Rent tier index for each upgrade level (0 = bare land … 4 = Starbase). */
const TIER_INDEX: Record<UpgradeLevel, number> = {
	0: 0,
	1: 1,
	2: 2,
	3: 3,
	starbase: 4,
};

/**
 * Sector Pressure — the transparent escalation mechanic (Milestone 4).
 *
 * The balance simulation showed standard matches stalling: the Mission Grant
 * (+200 CR per Earth passage) outpaces early rent, so solvent crews never die
 * and eliminations never arrive. Rather than flipping the optional Turn Limit
 * ON or adding a silent turn cutoff, rents escalate once the sector heats up:
 * from round {PRESSURE_START_ROUND} onward, every rent (planets, moons, and
 * galaxies alike) is multiplied by {PRESSURE_GROWTH} per round past the start.
 *
 * The rule is deterministic (a pure function of the round), visible in the UI
 * (Help screen, Property Inspector, HUD badge), and never changes early-game
 * values — rounds below the start compute exactly the documented rents.
 */
export const PRESSURE_START_ROUND = 10;
export const PRESSURE_GROWTH = 1.25;

/** The rent multiplier for a given round (1 below the Pressure start). */
export function pressureMultiplier(round: number): number {
	if (round < PRESSURE_START_ROUND) return 1;
	return PRESSURE_GROWTH ** (round - PRESSURE_START_ROUND + 1);
}

/** Number of sellable upgrade tiers built on a property (Starbase counts as 4). */
export function upgradeTierCount(level: UpgradeLevel): number {
	return level === "starbase" ? OUTPOST_MAX + 1 : level;
}

/** The next upgrade level, or null when the property is fully built out. */
export function nextUpgradeLevel(level: UpgradeLevel): UpgradeLevel | null {
	switch (level) {
		case 0:
			return 1;
		case 1:
			return 2;
		case 2:
			return 3;
		case 3:
			return "starbase";
		default:
			return null;
	}
}

/** The level left after selling the top tier (a Starbase falls back to 3 Outposts). */
export function previousUpgradeLevel(level: UpgradeLevel): UpgradeLevel | null {
	switch (level) {
		case 1:
			return 0;
		case 2:
			return 1;
		case 3:
			return 2;
		case "starbase":
			return 3;
		default:
			return null;
	}
}

/** Cost of the next upgrade tier: half the property's purchase price. */
export function upgradeCost(space: PropertySpace): number {
	return space.price / 2;
}

/** Refund for selling the top upgrade tier: 50% of what that tier cost. */
export function upgradeSellValue(space: PropertySpace): number {
	return upgradeCost(space) / 2;
}

/** Payout for mortgaging a property: 50% of its purchase price. */
export function mortgageValue(space: PropertySpace | { price: number }): number {
	return space.price / 2;
}

/** Ring indices of the two properties sharing the landed space's color group. */
function pairIndices(space: PropertySpace): number[] {
	const indices: number[] = [];
	for (let i = 0; i < BOARD_SIZE; i++) {
		const s = getSpace(i);
		if (s.kind === "property" && s.colorGroup === space.colorGroup) indices.push(i);
	}
	return indices;
}

/** True when one player owns both properties of the landed space's color pair. */
export function ownsColorPair(ownership: Ownership, index: number): boolean {
	const space = getSpace(index);
	if (space.kind !== "property") return false;
	const record = ownership[index];
	if (!record) return false;
	const pair = pairIndices(space);
	return pair.length === 2 && pair.every((i) => ownership[i]?.ownerId === record.ownerId);
}

/** Galaxies controlled by a player — drives Warp Gate rent scaling. */
export function galaxiesOwned(ownership: Ownership, ownerId: number): number {
	let count = 0;
	for (let i = 0; i < BOARD_SIZE; i++) {
		if (getSpace(i).kind === "galaxy" && ownership[i]?.ownerId === ownerId) count++;
	}
	return count;
}

/**
 * Rent owed when a ship lands on `index`.
 *  - Unowned or mortgaged → 0.
 *  - Planet/Moon → tier rent × 2 when the owner holds the full color pair
 *    (the System Bonus), then × the Sector Pressure multiplier for the round.
 *  - Galaxy → baseRent × 2^(galaxies owned − 1), i.e. 25/50/100/200, also
 *    scaled by Sector Pressure.
 * `round` defaults to 1 so callers (and tests) that predate escalation keep
 * the documented base values.
 */
export function computeRent(ownership: Ownership, index: number, round = 1): number {
	const space = getSpace(index);
	const record = ownership[index];
	if (!record || record.mortgaged) return 0;
	const pressure = pressureMultiplier(round);
	if (space.kind === "property") {
		const tier = TIER_INDEX[record.upgrades];
		const rent = space.rent[tier];
		const paired = ownsColorPair(ownership, index) ? rent * 2 : rent;
		return Math.round(paired * pressure);
	}
	if (space.kind === "galaxy") {
		const owned = galaxiesOwned(ownership, record.ownerId);
		if (owned === 0) return 0;
		return Math.round(space.baseRent * 2 ** (owned - 1) * pressure);
	}
	return 0;
}

/** True when the owner may build the next tier on `index` right now. */
export function canBuildUpgrade(ownership: Ownership, index: number, playerId: number): boolean {
	const space = getSpace(index);
	if (space.kind !== "property") return false;
	const record = ownership[index];
	if (!record || record.ownerId !== playerId || record.mortgaged) return false;
	if (record.upgrades === "starbase") return false;
	if (record.upgrades < OUTPOST_MAX) return true;
	// Three Outposts built: the Starbase (tier 4) needs the full color pair.
	return ownsColorPair(ownership, index);
}

/**
 * Total credits a player could raise by selling every upgrade tier and then
 * mortgaging every unmortgaged property they own. Upgrades must be sold before
 * a property can be mortgaged, so the two pools never overlap.
 */
export function liquidationValue(ownership: Ownership, playerId: number): number {
	let total = 0;
	for (const [key, record] of Object.entries(ownership)) {
		if (record.ownerId !== playerId || record.mortgaged) continue;
		const space = getSpace(Number(key));
		if (space.kind === "property") {
			total += upgradeTierCount(record.upgrades) * upgradeSellValue(space);
			total += mortgageValue(space);
		} else if (space.kind === "galaxy") {
			total += mortgageValue(space);
		}
	}
	return total;
}

/** The two ring indices of a color pair, or null when the space is not a property. */
export function colorPairIndices(space: PropertySpace): readonly [number, number] | null {
	const pair = pairIndices(space);
	if (pair.length !== 2) return null;
	return [pair[0] as number, pair[1] as number];
}

/** Convenience: every property index on the board (for tests and UI lists). */
export function propertyIndices(): number[] {
	const indices: number[] = [];
	BOARD.forEach((s, i) => {
		if (s.kind === "property") indices.push(i);
	});
	return indices;
}

/**
 * Net worth — the Turn-Limit victory metric: credits plus the purchase price
 * of every unmortgaged property/galaxy, plus the resale value of every upgrade
 * tier built on them (a Starbase counts as 4 tiers). Mortgaged worlds count
 * for nothing: their price is already spent. Ties are broken by lowest player
 * id in `game.ts` (players are scanned in id order with strict improvement).
 */
export function netWorth(ownership: Ownership, playerId: number, credits: number): number {
	let total = credits;
	for (const [key, record] of Object.entries(ownership)) {
		if (record.ownerId !== playerId || record.mortgaged) continue;
		const space = getSpace(Number(key));
		if (space.kind !== "property" && space.kind !== "galaxy") continue;
		total += space.price;
		if (space.kind === "property") {
			total += upgradeTierCount(record.upgrades) * upgradeSellValue(space);
		}
	}
	return total;
}
