import { rollDiceAndMove } from "./game";
import { STARTING_CREDITS } from "./rules";
import type { AssetTier, GameState } from "./types";

export function at(state: GameState, position: number, credits = STARTING_CREDITS): GameState {
	return {
		...state,
		players: state.players.map((player, index) =>
			index === 0
				? {
						...player,
						position,
						credits,
						inBlackHole: position === 14,
						blackHoleTurns: position === 14 ? 1 : 0,
					}
				: player,
		),
	};
}

export function own(
	state: GameState,
	spaceIndex: number,
	ownerId: number,
	tier: AssetTier = 0,
): GameState {
	return {
		...state,
		assets: state.assets.map((asset) =>
			asset.spaceIndex === spaceIndex ? { ...asset, ownerId, tier, mortgaged: false } : asset,
		),
	};
}

export function drawAt(state: GameState, cardId: Parameters<typeof rollDiceAndMove>[3]) {
	return rollDiceAndMove(at(state, 2), [1, 1], () => 0, cardId);
}
