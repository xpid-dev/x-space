/**
 * Shared turn-order / elimination helpers (pure).
 * Single source of truth for skip-bankrupt logic and winner detection.
 */

import type { GameState, PlayerState } from "./types";

export function isActivePlayer(p: PlayerState): boolean {
	return !p.bankrupt;
}

export function activePlayers(state: GameState): PlayerState[] {
	return state.players.filter((p) => !p.bankrupt);
}

/** Next non-bankrupt player index, wrapping around the table. */
export function nextActiveIndex(state: GameState, from: number): number {
	const len = state.players.length;
	for (let i = 1; i <= len; i++) {
		const idx = (from + i) % len;
		if (!state.players[idx].bankrupt) return idx;
	}
	return from;
}

/**
 * Winner detection: exactly one active player remains → that player wins.
 * Returns the state (possibly unchanged when the match is already over or
 * zero/all players are active). The `winnerIndex` is a monotonic, terminal
 * flag — once set it never changes.
 */
export function resolveWinner(state: GameState): GameState {
	if (state.winnerIndex !== null) return state;
	const active = activePlayers(state);
	if (active.length !== 1) return state;
	return {
		...state,
		winnerIndex: active[0].id,
	};
}
