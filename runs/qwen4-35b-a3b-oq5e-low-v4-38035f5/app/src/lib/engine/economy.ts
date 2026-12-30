/**
 * Space Monopoly — pure economy math (docs/3-milestone-economy.md).
 *
 * Single source of truth for rent, the System Bonus pair doubling, Galaxy scaling, and
 * upgrade/liquidation values. Zero Svelte/DOM/timers; every function is a pure read or
 * a pure value computation over the ownership record (absent entry = unowned).
 *
 * Rules pinned here (and by economy.test.ts):
 *  - Planets/Moons: rent = rentTiers[outposts] (index 4 = Starbase), doubled when the owner
 *    holds both, unmortgaged tiles of the tile's color pair (System Bonus).
 *  - Galaxies: rent = GALAXY_RENT[galaxies owned], counting only unmortgaged galaxies.
 *  - A mortgaged tile collects no rent; a mortgaged pair-mate voids the System Bonus and
 *    the Starbase unlock (consistent exclusion rule).
 *  - Build cost = list price; liquidation (sale/mortgage) refunds 50% floored to whole CR.
 *  - Deep-Space Tariff (M4 escalation, docs/5-milestone-polish.md §4): from round 25 on,
 *    every rent scales +5% per round past the start. Mission Grant inflation otherwise
 *    lets solvent survivors stall forever; the tariff tightens the sector net so standard
 *    matches always converge by elimination. Transparent + Flight-Manual documented —
 *    never a silent cutoff. Default round 1 keeps early-game math byte-identical.
 */
import { SPACES, sectorPair, spaceAt } from "./board";
import type { GalaxySpace, GameState, OwnedTile, PropertySpace, SpaceVariant } from "./types";

/** Galaxy rent schedule indexed by unmortgaged galaxies owned (1→25, 2→50, 3→100, 4→200). */
export const GALAXY_RENT: readonly number[] = [0, 25, 50, 100, 200];

/** Deep-Space Tariff: the round the late-match rent escalation kicks in (M4). */
export const TARIFF_START_ROUND = 25;
/** Per-round rent scale past the tariff start (+5% per round). */
const TARIFF_RATE = 0.05;

/** Late-round rent multiplier: 1× through round 24, then +5% per round (unbounded —
 *  the growth guarantee that makes every standard match converge by elimination). */
export function tariffMultiplier(round: number): number {
	return round <= TARIFF_START_ROUND ? 1 : 1 + TARIFF_RATE * (round - TARIFF_START_ROUND);
}

/** Ring indices of the four Galaxy / warp gates, in board order. */
const GALAXY_INDICES: readonly number[] = SPACES.filter((space) => space.kind === "galaxy").map(
	(space) => space.index,
);

/** Outpost construction cost equals the property's list price (spec-silent; pinned choice). */
export function buildCost(space: PropertySpace): number {
	return space.price;
}

/** 50% liquidation value (sold upgrade tier or mortgaged property), floored to whole CR. */
export function liquidationValue(cost: number): number {
	return Math.floor(cost / 2);
}

/** Ownership record for a ring index (undefined = unowned). */
export function ownerOf(
	ownership: Readonly<Record<number, OwnedTile>>,
	index: number,
): OwnedTile | undefined {
	return ownership[index];
}

/** True when `space` can be bought/owned at all (planets, moons, galaxies). */
export function isPurchasable(space: SpaceVariant): space is PropertySpace | GalaxySpace {
	return space.kind === "property" || space.kind === "galaxy";
}

/**
 * System Bonus gate: the owner holds both tiles of `space`'s color pair and neither is
 * mortgaged. Doubles rent and unlocks the Starbase tier; mortgaged pair-mates void it.
 */
export function holdsPair(
	ownership: Readonly<Record<number, OwnedTile>>,
	space: PropertySpace,
	ownerId: number,
): boolean {
	const pair = sectorPair(space.sector);
	if (!pair) {
		return false;
	}
	for (const index of pair) {
		const owned = ownership[index];
		if (!owned || owned.ownerId !== ownerId || owned.mortgaged) {
			return false;
		}
	}
	return true;
}

/** Count of a commander's unmortgaged Galaxies (drives Galaxy rent scaling). */
export function countGalaxies(
	ownership: Readonly<Record<number, OwnedTile>>,
	ownerId: number,
): number {
	let count = 0;
	for (const index of GALAXY_INDICES) {
		const owned = ownership[index];
		if (owned && owned.ownerId === ownerId && !owned.mortgaged) {
			count += 1;
		}
	}
	return count;
}

/**
 * Live rent for a landed tile. 0 when unowned or mortgaged; planets/moons scale by
 * Outposts/Starbase tier and double under the System Bonus; Galaxies scale by owned count.
 * `round` applies the Deep-Space Tariff escalation (default 1 = no escalation, keeping
 * every early-game/pinned-test value byte-identical).
 */
export function computeRent(
	ownership: Readonly<Record<number, OwnedTile>>,
	spaceIndex: number,
	round = 1,
): number {
	const space = spaceAt(spaceIndex);
	if (!isPurchasable(space)) {
		return 0;
	}
	const owned = ownership[spaceIndex];
	if (!owned || owned.mortgaged) {
		return 0;
	}
	let rent: number;
	if (space.kind === "galaxy") {
		const count = Math.min(countGalaxies(ownership, owned.ownerId), GALAXY_RENT.length - 1);
		rent = GALAXY_RENT[count] ?? 0;
	} else {
		const tier = space.rentTiers[owned.outposts] ?? 0;
		rent = holdsPair(ownership, space, owned.ownerId) ? tier * 2 : tier;
	}
	return Math.round(rent * tariffMultiplier(round));
}

/**
 * True when the tile accepts the next upgrade tier: Outposts 1–3 need no pair; the
 * Starbase (tier 4) requires the full, unmortgaged color pair. Galaxies are never buildable.
 */
export function canBuildOn(
	ownership: Readonly<Record<number, OwnedTile>>,
	space: PropertySpace,
	ownerId: number,
): boolean {
	const owned = ownership[space.index];
	if (!owned || owned.ownerId !== ownerId || owned.outposts >= 4) {
		return false;
	}
	return owned.outposts < 3 || holdsPair(ownership, space, ownerId);
}

/** Human-readable tier label for dialog copy and dispatch lines. */
export function tierLabel(outposts: number): string {
	if (outposts === 0) {
		return "Base charter";
	}
	if (outposts === 4) {
		return "Starbase";
	}
	return `Outpost ${String(outposts)}`;
}

/**
 * Canonical net worth (M7 single source of truth): credits plus the list prices of
 * every unmortgaged holding. Build costs never count (the Turn-Limit scorer in
 * movement.ts, the Victory debrief, and M7 trade/AI valuations all read this).
 */
export function computeNetWorth(state: GameState, playerId: number): number {
	const player = state.players.find((candidate) => candidate.id === playerId);
	if (!player) {
		return 0;
	}
	let worth = player.credits;
	for (const [key, owned] of Object.entries(state.ownership)) {
		if (owned.ownerId !== playerId || owned.mortgaged) {
			continue;
		}
		const space = spaceAt(Number(key));
		if (isPurchasable(space)) {
			worth += space.price;
		}
	}
	return worth;
}
