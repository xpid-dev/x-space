/**
 * Perimeter placement for the 28-space ring on a `cols` × `rows` CSS grid.
 *
 * Traversal starts at the bottom-right cell (space 0), runs left along the
 * bottom edge, up the left edge, right along the top edge, then down the
 * right edge — the same clockwise order the 8×8 layout used, generalised so
 * narrow screens can use a taller, wider-per-tile 6×10 grid instead of
 * squeezing 8 columns into 390px.
 *
 * A valid grid satisfies `2 * cols + 2 * rows - 4 === 28` (the perimeter
 * cell count); anything else cannot hold the ring exactly once.
 */
export interface GridCell {
	row: number;
	col: number;
}

export function perimeterPositions(cols: number, rows: number): GridCell[] {
	if (cols < 2 || rows < 2 || 2 * cols + 2 * rows - 4 !== 28) {
		throw new RangeError(`grid ${cols}x${rows} does not hold a 28-space perimeter`);
	}
	const cells: GridCell[] = [];
	// Bottom edge, right -> left: indices 0 .. cols-1
	for (let i = 0; i < cols; i += 1) cells.push({ row: rows, col: cols - i });
	// Left edge, bottom -> top (excluding the shared corner): cols .. cols+rows-3
	for (let r = rows - 1; r >= 2; r -= 1) cells.push({ row: r, col: 1 });
	// Top edge, left -> right (left loop stops above the top-left corner)
	for (let c = 1; c <= cols; c += 1) cells.push({ row: 1, col: c });
	// Right edge, top -> bottom (excluding both shared corners)
	for (let r = 2; r <= rows - 1; r += 1) cells.push({ row: r, col: cols });
	return cells;
}
