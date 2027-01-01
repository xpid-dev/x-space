/**
 * Ring → grid-cell mapping for the perimeter board.
 *
 * Traversal is clockwise from the bottom-right corner (index 0):
 * west along the bottom row, north up the left column, east along the
 * top row, then south down the right column. The ring always has 28
 * spaces, so `cols + rows === 16` (perimeter = 2*cols + 2*rows - 4).
 * Indices 0 and 14 are grid corners in every geometry; 7 and 21 are
 * corners only in the 8×8 layout (mid-edge in 10×6 / 6×10).
 */
export function cellFor(index: number, cols: number, rows: number): { col: number; row: number } {
	if (index < cols) {
		// Bottom row, right → left.
		return { col: cols - 1 - index, row: rows - 1 };
	}
	const leftStart = cols;
	if (index < leftStart + rows - 2) {
		// Left column, bottom → top (corner cells excluded).
		return { col: 0, row: rows - 2 - (index - leftStart) };
	}
	const topStart = leftStart + rows - 2;
	if (index < topStart + cols) {
		// Top row, left → right (includes both top corners).
		return { col: index - topStart, row: 0 };
	}
	// Right column, top → bottom (corner cells excluded).
	return { col: cols - 1, row: 1 + (index - topStart - cols) };
}
