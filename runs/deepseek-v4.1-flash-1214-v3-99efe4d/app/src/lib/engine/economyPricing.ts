import { BOARD_SIZE, getSpace, propertyGroupIndexes } from "./board";
import { rentEscalationMultiplier } from "./escalation";
import type {
	ColorGroup,
	GalaxySpace,
	GameState,
	Ownership,
	Player,
	PropertySpace,
	Space,
	UpgradeLevel,
} from "./types";

export const MAX_OUTPOST_LEVEL = 3;
export const STARBASE_LEVEL = 4;
export const SYSTEM_BONUS_MULTIPLIER = 2;

export function createEmptyOwnership(): readonly (Ownership | null)[] {
	return Array.from({ length: BOARD_SIZE }, () => null);
}

export function isOwnableSpace(space: Space): space is PropertySpace | GalaxySpace {
	return space.kind === "property" || space.kind === "galaxy";
}

export function getPlayerById(state: GameState, playerId: number): Player | null {
	return state.players.find((player) => player.id === playerId) ?? null;
}

export function getOwnership(state: GameState, index: number): Ownership | null {
	return state.ownership[index] ?? null;
}

export function ownsPair(state: GameState, ownerId: number, group: ColorGroup): boolean {
	const indexes = propertyGroupIndexes(group);
	return (
		indexes.length === 2 && indexes.every((index) => state.ownership[index]?.ownerId === ownerId)
	);
}

/** Total Galaxies owned, including mortgaged ones (they still count for scaling). */
export function ownedGalaxiesCount(state: GameState, ownerId: number): number {
	let count = 0;
	state.ownership.forEach((entry, index) => {
		if (entry?.ownerId === ownerId && getSpace(index).kind === "galaxy") {
			count += 1;
		}
	});
	return count;
}

/** Active rent tier for a property, doubled when the owner holds the color pair. */
export function propertyRent(space: PropertySpace, level: UpgradeLevel, hasPair: boolean): number {
	const base = space.rentTiers[level] ?? 0;
	return base * (hasPair ? SYSTEM_BONUS_MULTIPLIER : 1);
}

/** Rent scaling for a galaxy based on how many galaxies the owner controls (1–4). */
export function galaxyRent(space: GalaxySpace, galaxiesOwned: number): number {
	const clamped = Math.min(space.rentByGalaxyCount.length, Math.max(1, galaxiesOwned));
	return space.rentByGalaxyCount[clamped - 1] ?? 0;
}

export function upgradeCost(space: PropertySpace): number {
	return Math.round(space.price / 2);
}

export function upgradeSellValue(space: PropertySpace): number {
	return Math.floor(upgradeCost(space) / 2);
}

export function mortgageValue(space: PropertySpace | GalaxySpace): number {
	return Math.floor(space.price / 2);
}

/** Rent before escalation, used by Inspector tables and help copy. */
export function baseRentForSpace(state: GameState, index: number): number {
	const space = getSpace(index);
	const entry = state.ownership[index];
	if (!entry || entry.mortgaged) {
		return 0;
	}
	if (space.kind === "property") {
		return propertyRent(space, entry.level, ownsPair(state, entry.ownerId, space.colorGroup));
	}
	if (space.kind === "galaxy") {
		return galaxyRent(space, ownedGalaxiesCount(state, entry.ownerId));
	}
	return 0;
}

/** Fully escalated rent charged when a rival lands on a space. */
export function rentForSpace(state: GameState, index: number): number {
	return baseRentForSpace(state, index) * rentEscalationMultiplier(state.round);
}

export type UpgradeBlockReason =
	| "not-property"
	| "not-owned"
	| "mortgaged"
	| "max-level"
	| "pair-required"
	| "insufficient-credits"
	| "insufficient-owner-credits";

/**
 * Canonical eligibility check for the next on-landing upgrade. Returns `null`
 * when the next build is legal and affordable. `playerId` is the owner/landing
 * player; affordability always checks the owner's balance.
 */
export function upgradeBlockReason(
	state: GameState,
	index: number,
	playerId: number,
): UpgradeBlockReason | null {
	const space = getSpace(index);
	if (space.kind !== "property") {
		return "not-property";
	}
	const entry = state.ownership[index];
	if (!entry || entry.ownerId !== playerId) {
		return "not-owned";
	}
	if (entry.mortgaged) {
		return "mortgaged";
	}
	if (entry.level >= STARBASE_LEVEL) {
		return "max-level";
	}
	if (entry.level >= MAX_OUTPOST_LEVEL && !ownsPair(state, playerId, space.colorGroup)) {
		return "pair-required";
	}
	const player = getPlayerById(state, playerId);
	if (!player || player.credits < upgradeCost(space)) {
		return "insufficient-credits";
	}
	return null;
}
