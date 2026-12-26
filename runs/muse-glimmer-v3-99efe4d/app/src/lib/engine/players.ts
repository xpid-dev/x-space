import type { GameState, Player } from "./types";

/** Shared player-state helpers. Imports only `types.ts` so rent,
 * bankruptcy, movement, and AI can all depend on this module without
 * cycles through `economy.ts`. */

export function withPlayer(
	players: readonly Player[],
	id: number,
	patch: Partial<Player>,
): Player[] {
	return players.map((p) => (p.id === id ? { ...p, ...patch } : { ...p }));
}

export function activePlayer(state: GameState): Player | undefined {
	return state.players[state.currentPlayerIndex];
}

/**
 * Index of the next non-bankrupt player strictly after `fromIndex`,
 * wrapping around the ring. Null when every player is bankrupt.
 */
export function nextNonBankruptIndex(state: GameState, fromIndex: number): number | null {
	if (state.players.every((p) => p.bankrupt)) return null;
	let next = fromIndex;
	do {
		next = (next + 1) % state.players.length;
	} while (state.players[next]?.bankrupt);
	return next;
}
