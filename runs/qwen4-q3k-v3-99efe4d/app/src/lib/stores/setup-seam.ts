import type { GameState, PropertyRecord } from "$lib/engine/types";

/**
 * The `?setup=` deterministic economy seam (Milestone 4 test tooling) — kept
 * in its own module so `game.svelte.ts` stays lean against the LOC ratchet.
 * Pure: seeds a fresh match state without touching the engine or the DOM.
 */

/** Optional `?setup=` seed for deterministic economy tests. */
export interface SetupSeam {
	readonly credits?: number[];
	readonly positions?: number[];
	/** [playerId, spaceIndex] pairs assigned as owned, unbuilt, unmortgaged. */
	readonly own?: ReadonlyArray<readonly [number, number]>;
	/** Seeds the round counter (test seam: Sector Pressure UI at round ≥ 10). */
	readonly round?: number;
}

/** Applies a `?setup=` seed to a fresh match (test seam only). */
export function applySetupSeam(state: GameState, seam: SetupSeam): GameState {
	let next = state;
	if (seam.credits) {
		next = {
			...next,
			players: next.players.map((pl, i) => ({ ...pl, credits: seam.credits?.[i] ?? pl.credits })),
		};
	}
	if (seam.positions) {
		next = {
			...next,
			players: next.players.map((pl, i) => ({
				...pl,
				position: seam.positions?.[i] ?? pl.position,
			})),
		};
	}
	if (seam.own) {
		const ownership: Record<number, PropertyRecord> = { ...next.ownership };
		for (const [playerId, spaceIndex] of seam.own) {
			ownership[spaceIndex] = { ownerId: playerId, upgrades: 0, mortgaged: false };
		}
		next = { ...next, ownership };
	}
	if (seam.round !== undefined) {
		next = { ...next, round: seam.round };
	}
	return next;
}
