import type { FlightResult, GameState } from "$lib/engine/types";

export function playerNameFor(game: GameState, id: number): string {
	return game.players.find((player) => player.id === id)?.name ?? `PLAYER-${id + 1}`;
}

export function arrivalMessage(result: FlightResult): string {
	const player = result.state.players.find((candidate) => candidate.id === result.playerId);
	const name = player?.name ?? `PLAYER-${result.playerId + 1}`;
	const sector = String(player?.position ?? 0).padStart(2, "0");
	return player?.inBlackHole
		? `EVENT HORIZON LOCK · ${name} trapped at Sector ${sector}`
		: `${name} · ARRIVED · SECTOR ${sector}`;
}
