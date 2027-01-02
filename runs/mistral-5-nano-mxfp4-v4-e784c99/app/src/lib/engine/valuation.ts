import { getSpace } from "./board";
import { type GameState, type PropertySpace, PURCHASABLE_INDICES } from "./types";

export function upgradeCost(space: PropertySpace): number {
	return space.price / 2;
}

/** Canonical net worth: reserve plus sector value and built structure value. */
export function netWorth(state: GameState, playerId: number): number {
	const player = state.players.find((candidate) => candidate.id === playerId);
	if (!player) throw new Error(`Unknown player ${playerId}`);
	const assets = PURCHASABLE_INDICES.reduce((total, index) => {
		const holding = state.holdings[index];
		if (holding.status !== "owned" || holding.ownerId !== playerId) return total;
		const space = getSpace(index);
		if (space.kind !== "property" && space.kind !== "galaxy") return total;
		const structures = space.kind === "property" && holding.kind === "property" ? holding.tier : 0;
		return total + space.price + (space.kind === "property" ? structures * upgradeCost(space) : 0);
	}, 0);
	return player.credits + assets;
}
