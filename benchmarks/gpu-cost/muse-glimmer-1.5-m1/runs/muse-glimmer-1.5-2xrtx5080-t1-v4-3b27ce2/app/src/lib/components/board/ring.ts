import { BOARD_SIZE } from "$lib/engine/board";

/**
 * Logical 8-per-side ring (the only rectangular perimeter whose corners land
 * on 0/7/14/21). View-only: tiles stretch to fill the viewport, so aspect
 * adapts while corner invariants hold. Clockwise from bottom-right (0)
 * along the bottom, up the left, across the top, down the right.
 * Returns 1-indexed CSS grid column/row.
 */
export function tilePlacement(index: number): { col: number; row: number } {
	const i = ((index % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
	if (i < 8) return { col: 8 - i, row: 8 }; // bottom: 0 right -> 7 left
	if (i < 15) return { col: 1, row: 8 - (i - 7) }; // left: 8..14 top
	if (i < 22) return { col: i - 13, row: 1 }; // top: 15..21 left -> right
	return { col: 8, row: i - 20 }; // right: 22..27 top -> bottom
}

export const GRID_COLS = 8;
export const GRID_ROWS = 8;
/** Center void occupied by the Command Deck on wide layouts: cols 2-7, rows 2-7. */
export const CENTER_SPAN = { colStart: 2, rowStart: 2, colSpan: 6, rowSpan: 6 };
