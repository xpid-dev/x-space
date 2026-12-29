import type { GameState, LogEntry, LogKind, PendingAction, Player, PlayerId } from "./types";

export const LOG_LIMIT = 200;

export function rollDie(rng: () => number): number {
	return 1 + Math.floor(rng() * 6);
}

export function withPlayer(state: GameState, player: Player): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === player.id ? player : { ...p })),
	};
}

export function playerById(state: GameState, id: PlayerId): Player {
	const player = state.players.find((p) => p.id === id);
	if (!player) throw new Error(`Unknown player ${id}`);
	return player;
}

export function appendLog(
	state: GameState,
	playerId: PlayerId | null,
	kind: LogKind,
	message: string,
): GameState {
	const seq = state.logSeq + 1;
	const entry: LogEntry = { seq, playerId, kind, message };
	return { ...state, logSeq: seq, log: [...state.log, entry].slice(-LOG_LIMIT) };
}

export function requirePending<T extends PendingAction["type"]>(
	state: GameState,
	type: T,
): Extract<PendingAction, { type: T }> {
	const pending = state.pendingAction;
	if (!pending) throw new Error(`No pending action; expected a ${type} decision`);
	if (pending.type !== type) {
		throw new Error(`Pending action is '${pending.type}', not '${type}'`);
	}
	return pending as Extract<PendingAction, { type: T }>;
}
