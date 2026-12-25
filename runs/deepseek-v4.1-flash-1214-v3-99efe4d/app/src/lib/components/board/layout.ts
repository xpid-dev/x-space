import { BOARD_SIZE } from "$lib/engine/board";

export interface GridCell {
	/** 1-indexed CSS grid row (1 = top). */
	row: number;
	/** 1-indexed CSS grid column (1 = left). */
	col: number;
}

/**
 * Maps canonical ring index → 8×8 perimeter cell.
 * Reference corners: 0 bottom-right, 7 bottom-left, 14 top-left, 21 top-right.
 * Movement from 0 travels clockwise (bottom edge right→left first).
 */
export function gridCellForSpace(index: number): GridCell {
	if (!Number.isInteger(index) || index < 0 || index >= BOARD_SIZE) {
		throw new RangeError(`Space index out of range: ${index}`);
	}
	if (index <= 7) {
		return { row: 8, col: 8 - index };
	}
	if (index <= 14) {
		return { row: 15 - index, col: 1 };
	}
	if (index <= 21) {
		return { row: 1, col: index - 13 };
	}
	return { row: index - 20, col: 8 };
}
