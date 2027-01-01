/** View-only ring geometry: perimeter of a `cols × rows` grid with
 *  `2*cols + 2*rows - 4 === 28`, clockwise from Earth (bottom-right).
 *  The 8×8 layout is the desktop/tablet default; narrow screens use 6×10
 *  so each tile is ~64px wide and labels stay horizontal and legible.
 *  The container stretches to fill the viewport, so tiles are rectangles
 *  whose aspect follows the screen — engine indices are geometry-agnostic. */
export const RING_COLS = 8;
export const RING_ROWS = 8;
export const MOBILE_RING_COLS = 6;
export const MOBILE_RING_ROWS = 10;

export function ringCoordinates(
	index: number,
	cols: number = RING_COLS,
	rows: number = RING_ROWS,
): { row: number; col: number } {
	if (index >= 0 && index < cols) return { row: rows - 1, col: cols - 1 - index }; // bottom, right->left
	if (index <= cols + rows - 2) return { row: rows - 2 - (index - cols), col: 0 }; // left, bottom->top
	if (index <= 2 * cols + rows - 4) return { row: 0, col: index - (cols + rows - 2) }; // top, left->right
	return { row: index - (2 * cols + rows - 3), col: cols - 1 }; // right, top->bottom
}
