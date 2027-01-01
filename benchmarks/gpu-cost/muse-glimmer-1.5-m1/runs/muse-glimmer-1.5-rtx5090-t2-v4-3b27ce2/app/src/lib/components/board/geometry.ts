export interface GridDims {
	cols: number;
	rows: number;
}

/** Perimeter invariant: cols + rows === 16, so the ring always has 2*(cols+rows)-4 = 28 cells. */
export function chooseDims(width: number, height: number): GridDims {
	if (width <= 0 || height <= 0) return { cols: 8, rows: 8 };
	const ratio = width / height;
	if (ratio >= 1.25) return { cols: 10, rows: 6 };
	if (ratio >= 1.0) return { cols: 9, rows: 7 };
	if (ratio <= 0.8) return { cols: 6, rows: 10 };
	if (ratio < 1.0) return { cols: 7, rows: 9 };
	return { cols: 8, rows: 8 };
}

export interface Cell {
	col: number; // 0-based, left → right
	row: number; // 0-based, top → bottom
}

/**
 * Ring placement in clockwise order starting at the bottom-right corner (index 0):
 * left along the bottom, up the left side, right along the top, down the right side.
 * Corner indices derive from the chosen dimensions — never hardcoded.
 */
export function ringPlacement(cols: number, rows: number): Cell[] {
	const cells: Cell[] = [];
	for (let col = cols - 1; col >= 0; col--) cells.push({ col, row: rows - 1 });
	for (let row = rows - 2; row >= 1; row--) cells.push({ col: 0, row });
	for (let col = 0; col <= cols - 1; col++) cells.push({ col, row: 0 });
	for (let row = 1; row <= rows - 2; row++) cells.push({ col: cols - 1, row });
	return cells;
}
