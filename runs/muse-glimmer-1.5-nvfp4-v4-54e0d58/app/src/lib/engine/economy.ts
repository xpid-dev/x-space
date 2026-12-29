import { BOARD, getSpace } from "./board";
import type { GameState, Ownership, Player, PlayerId, PropertySpace, Space } from "./types";

/**
 * Economy defaults (two-way-door, documented):
 * - Building an Outpost or a Starbase costs price/2.
 * - Selling a built tier refunds price/4 — 50% of its build cost.
 * - Mortgaging pays price/2. A mortgaged property yields no rent, cannot be
 *   upgraded, and breaks its color-pair bonus and galaxy count until the
 *   owner goes bankrupt (no un-mortgage path in Milestone 2).
 * - The System Bonus doubles the tier rent (including starbase tier 4) when
 *   the owner holds both, un-mortgaged, properties of a color pair.
 */

export function upgradeCost(space: PropertySpace): number {
	return Math.floor(space.price / 2);
}

export function sellRefund(space: PropertySpace): number {
	return Math.floor(space.price / 4);
}

export function mortgageValue(space: PropertySpace | { price: number }): number {
	return Math.floor(space.price / 2);
}

export function pairIndices(space: PropertySpace): number[] {
	return BOARD.filter(
		(s): s is PropertySpace => s.kind === "property" && s.colorGroup === space.colorGroup,
	).map((s) => s.index);
}

export function ownsPair(state: GameState, space: PropertySpace): boolean {
	const owner = state.ownership[space.index];
	if (!owner) return false;
	const indices = pairIndices(space);
	return (
		indices.length === 2 &&
		indices.every((idx) => {
			const o = state.ownership[idx];
			return o !== undefined && o.ownerId === owner.ownerId && !o.mortgaged;
		})
	);
}

/** Count of un-mortgaged Galaxies owned by a player (0-4). */
export function galaxyCount(state: GameState, ownerId: PlayerId): number {
	let count = 0;
	for (const space of BOARD) {
		if (space.kind !== "galaxy") continue;
		const o = state.ownership[space.index];
		if (o && o.ownerId === ownerId && !o.mortgaged) count += 1;
	}
	return count;
}

export type NextUpgrade = "outpost" | "starbase" | null;

/**
 * Next buildable tier on an owned property, or null when maxed, mortgaged,
 * or a starbase is gated by a missing color pair.
 */
export function nextUpgrade(
	state: GameState,
	space: PropertySpace,
	ownership: Ownership,
): NextUpgrade {
	if (ownership.mortgaged || ownership.starbase) return null;
	if (ownership.outposts < 3) return "outpost";
	return ownsPair(state, space) ? "starbase" : null;
}

/**
 * Late-round rent escalation (documented in Help and the Property Inspector):
 * rent grows ×1.6 each round (round 1 ×1, round 2 ×1.6, …) and caps at
 * ×20 from round 8. This counters Mission Grant (+200/lap) inflation so
 * standard matches end by elimination in 10–20 minutes without any round
 * cap — verified by the seeded balance suite in simulation.test.ts.
 */
export function rentMultiplier(round: number): number {
	return Math.min(20, 1.6 ** Math.max(0, round - 1));
}

/**
 * Rent charged for landing on `index`. Returns 0 for unowned, mortgaged,
 * non-property spaces, and properties with no owner. This is the owner's
 * rent regardless of renter: callers must check owner !== renter first
 * (landing on your own property never charges you).
 */
export function calculateRent(state: GameState, index: number): number {
	const space: Space = getSpace(index);
	const ownership = state.ownership[index];
	if (!ownership || ownership.mortgaged) return 0;
	const multiplier = rentMultiplier(state.round);
	if (space.kind === "property") {
		const tier = ownership.starbase ? 4 : ownership.outposts;
		const base = space.rentTiers[tier] ?? 0;
		return Math.round((ownsPair(state, space) ? base * 2 : base) * multiplier);
	}
	if (space.kind === "galaxy") {
		const count = galaxyCount(state, ownership.ownerId);
		if (count === 0) return 0;
		return Math.round((space.rentTiers[count - 1] ?? 0) * multiplier);
	}
	return 0;
}

/** Turn-Limit score: credits plus full prices of owned purchasables. Mortgage and build tier are ignored. */
export function netWorth(state: GameState, ownerId: PlayerId): number {
	let worth = 0;
	for (const player of state.players) {
		if (player.id === ownerId) worth += player.credits;
	}
	for (const [index, ownership] of Object.entries(state.ownership)) {
		if (!ownership || ownership.ownerId !== ownerId) continue;
		const space = getSpace(Number(index));
		if (space.kind === "property" || space.kind === "galaxy") worth += space.price;
	}
	return worth;
}

/** Highest net worth among non-bankrupt players; ties break on credits, then lower id. */
export function turnLimitWinner(state: GameState): PlayerId | null {
	const candidates = state.players.filter((p) => !p.bankrupt);
	if (candidates.length === 0) return null;
	let best: Player | null = null;
	for (const candidate of candidates) {
		if (!best) {
			best = candidate;
			continue;
		}
		const worth = netWorth(state, candidate.id);
		const bestWorth = netWorth(state, best.id);
		if (
			worth > bestWorth ||
			(worth === bestWorth &&
				(candidate.credits > best.credits ||
					(candidate.credits === best.credits && candidate.id < best.id)))
		) {
			best = candidate;
		}
	}
	return best?.id ?? null;
}
