import { getPropertiesInGroup, getSpace } from "./board";
import type {
	GalaxySpace,
	GameState,
	PropertyGroup,
	PropertyOwnership,
	PropertySpace,
	Space,
} from "./types";

/** Outposts allowed on a single planet before the Starbase unlocks. */
export const MAX_OUTPOSTS = 3;
/** Tier value that represents the Starbase. */
export const STARBASE_TIER = 4;
/** Owning both properties in a color pair doubles tier rent. */
export const SYSTEM_BONUS_MULTIPLIER = 2;
/** Selling an Outpost/Starbase returns half of its build cost. */
export const SELL_BACK_RATIO = 0.5;
/** Mortgaging a property returns half of its list price. */
export const MORTGAGE_RATIO = 0.5;
/** Hostile Takeover buys an un-upgraded rival planet for twice its list price. */
export const HOSTILE_TAKEOVER_MULTIPLIER = 2;
/**
 * Late-game Market Surge: rent doubles every ten rounds after round ten so a
 * long match between wealthy survivors always converges on a winner instead
 * of circulating rent forever. This is the canonical rent curve used by every
 * rent preview and payout.
 */
export const RENT_SURGE_START_ROUND = 10;
export const RENT_SURGE_INTERVAL = 10;

export type PurchasableSpace = PropertySpace | GalaxySpace;

export function isPurchasable(space: Space): space is PurchasableSpace {
	return space.kind === "property" || space.kind === "galaxy";
}

export function getOwnership(state: GameState, spaceIndex: number): PropertyOwnership | undefined {
	return state.ownership[spaceIndex];
}

export function getOwnerId(state: GameState, spaceIndex: number): number | null {
	return state.ownership[spaceIndex]?.ownerId ?? null;
}

export function isOwnedBy(state: GameState, spaceIndex: number, playerId: number): boolean {
	return getOwnerId(state, spaceIndex) === playerId;
}

/** True when one player owns every property in the color pair. */
export function ownsFullGroup(state: GameState, playerId: number, group: PropertyGroup): boolean {
	const properties = getPropertiesInGroup(group);
	return (
		properties.length > 0 &&
		properties.every((property) => isOwnedBy(state, property.index, playerId))
	);
}

export function countOwnedGalaxies(state: GameState, playerId: number): number {
	return Object.entries(state.ownership).filter(([index, ownership]) => {
		const space = getSpace(Number(index));
		return ownership.ownerId === playerId && space.kind === "galaxy";
	}).length;
}

export function countOwnedProperties(state: GameState, playerId: number): number {
	return Object.values(state.ownership).filter((ownership) => ownership.ownerId === playerId)
		.length;
}

export function getOwnedSpaceIndices(state: GameState, playerId: number): number[] {
	return Object.entries(state.ownership)
		.filter(([, ownership]) => ownership.ownerId === playerId)
		.map(([index]) => Number(index))
		.sort((a, b) => a - b);
}

/** Rent multiplier applied to every payout as the orbital market heats up. */
export function getRentSurgeMultiplier(round: number): number {
	if (!Number.isFinite(round) || round <= RENT_SURGE_START_ROUND) return 1;
	return 2 ** Math.floor((round - RENT_SURGE_START_ROUND) / RENT_SURGE_INTERVAL);
}

/** Human-readable label for the active Market Surge, e.g. "×4". */
export function getRentSurgeLabel(round: number): string | null {
	const multiplier = getRentSurgeMultiplier(round);
	return multiplier > 1 ? `×${multiplier}` : null;
}

/** Effective rent for a planet/moon, including the System Bonus and Market Surge. */
export function getPropertyRent(state: GameState, space: PropertySpace): number {
	const ownership = getOwnership(state, space.index);
	if (!ownership || ownership.mortgaged) return 0;

	const tier = Math.min(Math.max(ownership.upgrades, 0), STARBASE_TIER);
	const baseRent = space.rentTiers[tier] ?? 0;
	const hasSystemBonus = ownsFullGroup(state, ownership.ownerId, space.group);
	return (
		baseRent * (hasSystemBonus ? SYSTEM_BONUS_MULTIPLIER : 1) * getRentSurgeMultiplier(state.round)
	);
}

/** Effective rent for a galaxy, scaled by the owner's total galaxy count. */
export function getGalaxyRent(state: GameState, space: GalaxySpace): number {
	const ownership = getOwnership(state, space.index);
	if (!ownership || ownership.mortgaged) return 0;

	const owned = Math.min(Math.max(countOwnedGalaxies(state, ownership.ownerId), 1), 4);
	return (space.rentTiers[owned - 1] ?? 0) * getRentSurgeMultiplier(state.round);
}

/** Rent the active owner would collect for any purchasable space (0 when unowned). */
export function getSpaceRent(state: GameState, spaceIndex: number): number {
	const space = getSpace(spaceIndex);
	if (space.kind === "property") return getPropertyRent(state, space);
	if (space.kind === "galaxy") return getGalaxyRent(state, space);
	return 0;
}

/** Rent preview for a property at an explicit upgrade tier (used by upgrade prompts). */
export function getPropertyRentAtTier(
	state: GameState,
	space: PropertySpace,
	upgrades: number,
): number {
	const ownership = getOwnership(state, space.index);
	if (!ownership || ownership.mortgaged) return 0;

	const tier = Math.min(Math.max(upgrades, 0), STARBASE_TIER);
	const hasSystemBonus = ownsFullGroup(state, ownership.ownerId, space.group);
	return (
		(space.rentTiers[tier] ?? 0) *
		(hasSystemBonus ? SYSTEM_BONUS_MULTIPLIER : 1) *
		getRentSurgeMultiplier(state.round)
	);
}

/** Half of a single upgrade level's build cost, rounded down. */
export function getUpgradeSellValue(space: PropertySpace): number {
	return Math.floor(space.upgradeCost * SELL_BACK_RATIO);
}

export function getUpgradeSellTotal(space: PropertySpace, upgrades: number): number {
	return getUpgradeSellValue(space) * Math.min(Math.max(upgrades, 0), STARBASE_TIER);
}

export function getMortgageValue(space: PurchasableSpace): number {
	return Math.floor(space.price * MORTGAGE_RATIO);
}

/** Purchase price when seizing an un-upgraded rival planet. */
export function getHostileTakeoverPrice(space: PropertySpace): number {
	return space.price * HOSTILE_TAKEOVER_MULTIPLIER;
}

/**
 * Credits a player could still raise by selling every upgrade and mortgaging
 * every unmortgaged property. Used for bankruptcy guidance in the UI.
 */
export function getLiquidationCapacity(state: GameState, playerId: number): number {
	let capacity = 0;
	for (const index of getOwnedSpaceIndices(state, playerId)) {
		const space = getSpace(index);
		const ownership = getOwnership(state, index);
		if (!ownership) continue;

		if (space.kind === "property") {
			capacity += getUpgradeSellTotal(space, ownership.upgrades);
		}
		if (!ownership.mortgaged) {
			capacity += getMortgageValue(space as PurchasableSpace);
		}
	}
	return capacity;
}

/** Total assets (liquid credits plus listed value) for scoring. */
export function getNetWorth(state: GameState, playerId: number): number {
	const player = state.players.find((candidate) => candidate.id === playerId);
	if (!player) return 0;

	let worth = player.credits;
	for (const index of getOwnedSpaceIndices(state, playerId)) {
		const space = getSpace(index);
		const ownership = getOwnership(state, index);
		if (!ownership) continue;

		worth += space.kind === "property" || space.kind === "galaxy" ? space.price : 0;
		if (space.kind === "property") {
			worth += ownership.upgrades * space.upgradeCost;
		}
	}
	return worth;
}

export function getUpgradeLabel(upgrades: number): string {
	if (upgrades >= STARBASE_TIER) return "Starbase";
	if (upgrades <= 0) return "No upgrades";
	return `${upgrades} Outpost${upgrades === 1 ? "" : "s"}`;
}

export interface UpgradeAvailability {
	readonly allowed: boolean;
	readonly starbase: boolean;
	readonly reason: string | null;
}

/**
 * Canonical on-landing upgrade check: a maximum of three Outposts, with the
 * fourth tier (Starbase) requiring the full color pair.
 */
export function getUpgradeAvailability(
	state: GameState,
	playerId: number,
	space: PropertySpace,
): UpgradeAvailability {
	const ownership = getOwnership(state, space.index);
	const starbase = (ownership?.upgrades ?? 0) >= MAX_OUTPOSTS;

	if (!ownership || ownership.ownerId !== playerId) {
		return { allowed: false, starbase, reason: "You do not own this sector." };
	}
	if (ownership.mortgaged) {
		return { allowed: false, starbase, reason: "Mortgaged sectors cannot be upgraded." };
	}
	if (ownership.upgrades >= STARBASE_TIER) {
		return { allowed: false, starbase, reason: "Starbase already at maximum tier." };
	}
	if (ownership.upgrades >= MAX_OUTPOSTS && !ownsFullGroup(state, playerId, space.group)) {
		return {
			allowed: false,
			starbase,
			reason: "Own both sectors in the color pair to unlock the Starbase.",
		};
	}
	const player = state.players.find((candidate) => candidate.id === playerId);
	if (!player || player.credits < space.upgradeCost) {
		return { allowed: false, starbase, reason: `Requires ${space.upgradeCost} CR.` };
	}
	return { allowed: true, starbase, reason: null };
}
