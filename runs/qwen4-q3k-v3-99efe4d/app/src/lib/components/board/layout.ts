/**
 * Ring-index → grid-cell mapping (view layer only).
 *
 * The 28-space ring is laid out on an 8×8 CSS grid: corners at the four grid
 * corners, six tiles per side, indices increasing clockwise starting from the
 * bottom-right (Earth). The engine never sees these coordinates.
 *
 *   i in 0–6   bottom edge, right → left   (0 = bottom-right corner)
 *   i = 7      bottom-left corner
 *   i in 8–13  left edge, bottom → top
 *   i = 14     top-left corner
 *   i in 15–20 top edge, left → right
 *   i = 21     top-right corner
 *   i in 22–27 right edge, top → bottom
 */

export const GRID_SIZE = 8;

export interface Cell {
	/** 1-based CSS grid row. */
	readonly row: number;
	/** 1-based CSS grid column. */
	readonly col: number;
}

export function cellForIndex(index: number): Cell {
	const n = GRID_SIZE;
	const i = ((index % 28) + 28) % 28;
	if (i <= 6) return { row: n, col: n - i };
	if (i === 7) return { row: n, col: 1 };
	if (i <= 13) return { row: n - (i - 7), col: 1 };
	if (i === 14) return { row: 1, col: 1 };
	if (i <= 20) return { row: 1, col: i - 13 };
	if (i === 21) return { row: 1, col: n };
	return { row: i - 20, col: n };
}
