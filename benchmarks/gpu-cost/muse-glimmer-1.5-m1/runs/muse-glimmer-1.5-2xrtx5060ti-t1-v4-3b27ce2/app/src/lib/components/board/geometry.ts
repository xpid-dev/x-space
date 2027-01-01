/**
 * View-layer ring geometry. The engine ring order (0–27, corners at
 * 0/7/14/21) is invariant; the board renders an 8×8 perimeter whose rows
 * and columns stretch with `1fr` tracks to fill the viewport, so tiles
 * become rectangles on non-square screens instead of letterboxing.
 * Corner positions therefore always match the overview's reference layout.
 */
export const GRID_COLS = 8;
export const GRID_ROWS = 8;

export interface GridCell {
	/** 1-based CSS grid column. */
	col: number;
	/** 1-based CSS grid row. */
	row: number;
}

/** Map a ring index to its perimeter cell, clockwise from bottom-right. */
export function ringPosition(index: number): GridCell {
	if (index < 8) return { col: GRID_COLS - index, row: GRID_ROWS };
	if (index < 15) return { col: 1, row: GRID_ROWS - 1 - (index - 8) };
	if (index < 22) return { col: index - 13, row: 1 };
	return { col: GRID_COLS, row: index - 20 };
}

/** True when the viewport is portrait enough to compact tile copy. */
export function isPortrait(width: number, height: number): boolean {
	return height > width * 1.15;
}
