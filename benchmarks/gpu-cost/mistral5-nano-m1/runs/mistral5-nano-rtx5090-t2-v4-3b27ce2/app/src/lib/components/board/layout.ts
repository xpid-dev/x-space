import type { Player, SpaceIndex } from "$lib/engine/types";

export interface GridPosition {
	row: number;
	column: number;
}

export interface TokenView {
	player: Player;
	position: SpaceIndex;
	moving: boolean;
}

export type SpecialEffect = "earth" | "warp" | "capture" | "arrival";

export interface EffectView {
	id: number;
	kind: SpecialEffect;
	position: SpaceIndex;
}

/** Clockwise perimeter coordinates are view-only; the engine ring stays geometry-agnostic. */
export function gridPosition(index: SpaceIndex): GridPosition {
	if (index <= 7) return { row: 8, column: 8 - index };
	if (index <= 14) return { row: 15 - index, column: 1 };
	if (index <= 21) return { row: 1, column: index - 13 };
	return { row: index - 20, column: 8 };
}

/** Serpentine phone rows keep consecutive sectors physically adjacent. */
export function mobileGridPosition(index: SpaceIndex): GridPosition {
	const row = Math.floor(index / 4);
	const offset = index % 4;
	return {
		row: row + 2,
		column: (row % 2 === 0 ? offset : 3 - offset) + 1,
	};
}

export function initialPositions(players: readonly Player[]): Record<number, SpaceIndex> {
	const positions: Record<number, SpaceIndex> = {};
	for (const player of players) positions[player.id] = player.position;
	return positions;
}
