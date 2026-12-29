import { BOARD } from "./board";
import { shuffleItems } from "./cards";
import { QUICK_START_PROPERTIES_PER_PLAYER } from "./rules";
import type { GameState, RandomSource } from "./types";

export function dealQuickStart(state: GameState, random: RandomSource = () => 0): GameState {
	if (!state.modifiers.quickStart) return state;
	const propertyIndexes = BOARD.filter((space) => space.kind === "property").map(
		(space) => space.index,
	);
	const shuffled = shuffleItems(propertyIndexes, random);
	const required = state.players.length * QUICK_START_PROPERTIES_PER_PLAYER;
	if (shuffled.length < required) throw new RangeError("Not enough properties for Quick Start");
	let cursor = 0;
	const owners = new Map<number, number[]>();
	for (const player of state.players) {
		owners.set(player.id, shuffled.slice(cursor, cursor + QUICK_START_PROPERTIES_PER_PLAYER));
		cursor += QUICK_START_PROPERTIES_PER_PLAYER;
	}
	return {
		...state,
		assets: state.assets.map((asset) => {
			for (const [ownerId, indexes] of owners) {
				if (indexes.includes(asset.spaceIndex)) {
					return { ...asset, ownerId, tier: 0, mortgaged: false };
				}
			}
			return asset;
		}),
	};
}
