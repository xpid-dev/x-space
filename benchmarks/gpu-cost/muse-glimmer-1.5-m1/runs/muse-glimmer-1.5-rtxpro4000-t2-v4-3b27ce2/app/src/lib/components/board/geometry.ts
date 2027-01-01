/** View-only ring geometry. Invariant: perimeter cells 2*rows + 2*cols - 4 = 28 => rows + cols = 16. */
export interface Cell {
	row: number;
	col: number;
}

export function ringPlacement(rows: number, cols: number): Cell[] {
	const cells: Cell[] = [];
	// Walk clockwise starting bottom-right (index 0, Earth): left along bottom,
	// up the left edge, right along top, down the right edge.
	for (let c = cols - 1; c >= 0; c--) cells.push({ row: rows - 1, col: c });
	for (let r = rows - 2; r >= 0; r--) cells.push({ row: r, col: 0 });
	for (let c = 1; c < cols; c++) cells.push({ row: 0, col: c });
	for (let r = 1; r < rows - 1; r++) cells.push({ row: r, col: cols - 1 });
	return cells.slice(0, 28);
}

export function pickGrid(
	width: number,
	height: number,
	docked = false,
): { rows: number; cols: number } {
	// Docked (HUD below the board) on a narrow, portrait container: 8 columns
	// make ~44px tiles that cannot fit two-word names ("Transmission" alone
	// is wider than the tile). 4 columns give ~85px-wide landscape tiles whose
	// height still fits ribbon + 2-line name + readout + dock. Decide on
	// aspect (not an absolute height threshold): the grid choice itself
	// shifts the container height by ~30px, so a height threshold oscillates.
	if (docked && width < 560 && height >= 420 && width / height < 1.1) {
		return { rows: 12, cols: 4 };
	}
	const aspect = width / Math.max(1, height);
	if (aspect >= 1.5) return { rows: 6, cols: 10 };
	if (aspect >= 1.2) return { rows: 7, cols: 9 };
	return { rows: 8, cols: 8 };
}
