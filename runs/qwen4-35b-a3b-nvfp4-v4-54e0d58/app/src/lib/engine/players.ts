import type { GameState, PlayerState } from "./types";

/**
 * Neutral player-array helpers shared by game.ts and economy.ts.
 * Imports only types.ts — keeps the engine dependency graph acyclic:
 * players.ts → types.ts, economy.ts → {types, board, players}, game.ts → all of them.
 */

export function findPlayer(state: GameState, playerId: string): PlayerState {
	const player = state.players.find((p) => p.id === playerId);
	if (!player) throw new Error(`unknown player: ${playerId}`);
	return player;
}

export function withPlayer(
	state: GameState,
	playerId: string,
	patch: Partial<PlayerState>,
): readonly PlayerState[] {
	return state.players.map((p): PlayerState => (p.id === playerId ? { ...p, ...patch } : p));
}

/** Move `amount` credits from one player to another (toId null = credits vanish, e.g. bank). */
export function transferCredits(
	state: GameState,
	fromId: string,
	toId: string | null,
	amount: number,
): readonly PlayerState[] {
	return state.players.map((p): PlayerState => {
		if (p.id === fromId) return { ...p, credits: p.credits - amount };
		if (toId && p.id === toId) return { ...p, credits: p.credits + amount };
		return p;
	});
}
