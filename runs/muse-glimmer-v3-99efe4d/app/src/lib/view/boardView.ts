/** View-layer snapshots derived from the canonical game state. */

import { calculateRent } from "$lib/engine/economy";
import type { GameState, RollResult } from "$lib/engine/types";

/** Ownership/development snapshot per owned space, for SpaceTile badges. */
export function tileInfoFor(game: GameState) {
	return Object.fromEntries(
		Object.entries(game.properties).map(([index, prop]) => {
			const owner = game.players[prop.ownerId];
			return [
				Number(index),
				{
					ownerId: prop.ownerId,
					tier: prop.tier,
					mortgaged: prop.mortgaged,
					rent: calculateRent(game, Number(index)),
					ownerColor: owner?.color ?? "#fff",
					ownerName: owner?.name ?? "?",
				},
			];
		}),
	);
}

/** One-line mission-log entry for a settled roll. */
export function rollLogLine(result: RollResult, playerName: string): string {
	if (result.autoPaid) return `${playerName} paid ¢50 fuel and escaped the Black Hole.`;
	if (result.trapped && result.path.length === 0) {
		return `${playerName} rolled ${result.dice.join(" + ")} and stays in the Black Hole.`;
	}
	if (result.escaped)
		return `${playerName} rolled doubles and escaped! Moved to space ${result.finalPosition}.`;
	if (result.warpedTo !== undefined) {
		return `${playerName} warped ${result.warpedFrom} → ${result.warpedTo}${result.earthPayout ? ` (+¢${result.earthPayout})` : ""}.`;
	}
	if (result.earthPayout > 0) {
		return `${playerName} passed Earth (+¢${result.earthPayout}) → space ${result.finalPosition}.`;
	}
	if (result.trapped) return `${playerName} fell into the Black Hole!`;
	return `${playerName} rolled ${result.dice.join(" + ")} → space ${result.finalPosition}.`;
}
