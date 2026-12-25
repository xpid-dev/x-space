import type { Player } from "./types";

/**
 * Finds the next active player's index strictly after `fromIndex`, wrapping
 * around the roster. Returns `fromIndex` when no player is active.
 */
export function nextActivePlayerIndex(players: readonly Player[], fromIndex: number): number {
	const total = players.length;
	if (total === 0) {
		return fromIndex;
	}
	for (let offset = 1; offset <= total; offset += 1) {
		const candidate = (fromIndex + offset) % total;
		if (players[candidate]?.active) {
			return candidate;
		}
	}
	return fromIndex;
}

export interface TurnAdvance {
	index: number;
	wrapped: boolean;
}

/**
 * Advances to the next active commander and reports whether the cursor wrapped
 * past the highest seat (completing a full round).
 */
export function nextActivePlayerTurn(players: readonly Player[], fromIndex: number): TurnAdvance {
	const index = nextActivePlayerIndex(players, fromIndex);
	return { index, wrapped: index <= fromIndex };
}
