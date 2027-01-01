/** View-layer ring geometry: C + R = 16 gives a perimeter of exactly 28. */
export function colsForAspect(aspect: number): number {
	return Math.max(6, Math.min(11, Math.round(16 * (aspect / (aspect + 1)))));
}

export interface Cell {
	readonly row: number; // 1-based CSS grid line
	readonly col: number;
}

/**
 * Clockwise ring from bottom-right (index 0): bottom row right→left,
 * left column bottom→top, top row left→right, right column top→bottom.
 * Corner *indices* are logical (0/7/14/21); geometric corners land on
 * 0, C-1, C+R-2, 2C+R-3 and only coincide with logical corners at 8×8.
 */
export function ringPosition(index: number, cols: number, rows: number): Cell {
	if (index < cols) return { row: rows, col: cols - index };
	if (index < cols + rows - 1) return { row: rows - 1 - (index - cols), col: 1 };
	if (index < 2 * cols + rows - 2) return { row: 1, col: 2 + (index - (cols + rows - 1)) };
	return { row: 2 + (index - (2 * cols + rows - 2)), col: cols };
}
