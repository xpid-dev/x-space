/**
 * Shared seat helpers for the pure engine (M7 split): `clonePlayers` and
 * `playerAt` used to live in economy.ts, but auction.ts/trade.ts need them
 * too — and economy.ts imports auction.ts (the pass → auction hand-off), so
 * hoisting them here keeps the dependency graph one-way:
 *   economy → auction/trade → players → (board, log, types).
 * economy.ts re-exports both names for its existing consumers.
 */
import type { Player } from "./types";

export function clonePlayers(players: readonly Player[]): Player[] {
	return players.map((p) => ({ ...p }));
}

/** Index-safe player lookup (engine never trusts currentPlayerIndex). */
export function playerAt(players: readonly Player[], index: number): Player {
	const player = players[index];
	if (!player) throw new Error("Game has no players");
	return player;
}

/** Seat lookup by id; undefined when the seat does not exist. */
export function findPlayer(players: readonly Player[], id: number): Player | undefined {
	return players.find((p) => p.id === id);
}
