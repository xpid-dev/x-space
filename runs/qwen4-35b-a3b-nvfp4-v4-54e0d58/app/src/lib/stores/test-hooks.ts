import type { GameState, Ownership } from "$lib/engine/types";

/**
 * Deterministic state patchers for the E2E test seam (?test=1). Pure
 * transforms so the store methods stay one-liners and the hooks stay
 * unit-testable; production gameplay never touches these.
 */

/** Test-seam ownership record (numeric index keys survive page.evaluate as strings). */
export interface OwnershipPatch {
	readonly index: number;
	readonly outposts?: Ownership["outposts"];
	readonly starbase?: boolean;
	readonly mortgaged?: boolean;
}

export function withCredits(state: GameState, playerId: string, credits: number): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === playerId ? { ...p, credits } : p)),
	};
}

export function withPosition(state: GameState, playerId: string, pos: number): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === playerId ? { ...p, pos } : p)),
	};
}

/** Grant ownership records to `playerId`, replacing any the player already holds. */
export function withOwnerPatches(
	state: GameState,
	playerId: string,
	spaces: readonly OwnershipPatch[],
): GameState {
	const ownership: Record<number, Ownership> = { ...state.ownership };
	for (const key of Object.keys(ownership)) {
		if (ownership[Number(key)]?.ownerId === playerId) delete ownership[Number(key)];
	}
	for (const patch of spaces) {
		ownership[patch.index] = {
			ownerId: playerId,
			outposts: patch.outposts ?? 0,
			starbase: patch.starbase ?? false,
			mortgaged: patch.mortgaged ?? false,
		};
	}
	return { ...state, ownership };
}

export function withRound(state: GameState, round: number): GameState {
	return { ...state, round };
}
