import { BOARD_SPACES } from "$lib/engine/board";
import { BLACK_HOLE_INDEX, WORMHOLE_ALPHA_INDEX, WORMHOLE_BETA_INDEX } from "$lib/engine/types";

export interface BoardCell {
	row: number;
	column: number;
}

export interface BoardLayout {
	columns: number;
	rows: number;
	reflowed: boolean;
	cells: readonly BoardCell[];
}

function perimeterCells(): BoardCell[] {
	const side = WORMHOLE_ALPHA_INDEX;
	return BOARD_SPACES.map((space) => {
		const index = space.index;
		if (index <= side) return { row: side, column: side - index };
		if (index <= BLACK_HOLE_INDEX) return { row: BLACK_HOLE_INDEX - index, column: 0 };
		if (index <= WORMHOLE_BETA_INDEX) return { row: 0, column: index - BLACK_HOLE_INDEX };
		return { row: index - WORMHOLE_BETA_INDEX, column: side };
	});
}

/**
 * View-only geometry. Desktop/tablet retain the canonical eight-per-side ring;
 * phones reflow the same ordered sectors into four readable columns with the HUD
 * docked above them, rather than shrinking an eight-column board to 48px tiles.
 */
export function getBoardLayout(width: number): BoardLayout {
	if (width < 700) {
		return {
			columns: 4,
			rows: 7,
			reflowed: true,
			cells: BOARD_SPACES.map((space) => {
				const row = Math.floor(space.index / 4);
				const offset = space.index % 4;
				return { row, column: row % 2 === 0 ? offset : 3 - offset };
			}),
		};
	}
	return { columns: 8, rows: 8, reflowed: false, cells: perimeterCells() };
}
