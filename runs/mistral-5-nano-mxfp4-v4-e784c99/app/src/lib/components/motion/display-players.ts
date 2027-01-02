import type { FlightResult, GameState, Player, SpaceIndex } from "$lib/engine/types";
import type { ChoreographyPhase } from "./choreography";

export function resolveDisplayPlayers(
	game: GameState,
	displayPositions: readonly SpaceIndex[],
	activeResult: FlightResult | null,
	choreography: ChoreographyPhase,
	emittedEventCount: number,
): Player[] {
	return game.players.map((player) => {
		const position = displayPositions[player.id] ?? player.position;
		const result = activeResult;
		if (!result || result.playerId !== player.id || choreography === "settled") {
			return { ...player, position };
		}
		const escapeIndex = result.events.findIndex(
			(event) => event.type === "black-hole-escape" || event.type === "fuel-paid",
		);
		const trappedTurn = result.events.some((event) => event.type === "black-hole-trapped");
		const inBlackHole = escapeIndex >= 0 ? emittedEventCount <= escapeIndex : trappedTurn;
		return { ...player, position, inBlackHole };
	});
}
