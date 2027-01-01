/** View-layer ring geometry: ring index → 1-based CSS grid placement. */
export interface GridCell {
	column: number;
	row: number;
}

/**
 * Ring traversal: index 0 at bottom-right, increasing west along the bottom,
 * north up the left side, east along the top, south down the right side.
 * Perimeter is always 28 for any `cols + rows = 16`.
 */
export function ringCell(index: number, cols: number, rows: number): GridCell {
	if (index < cols) return { column: cols - index, row: rows };
	const afterBottom = index - cols;
	if (afterBottom < rows - 2) return { column: 1, row: rows - 1 - afterBottom };
	const afterLeft = afterBottom - (rows - 2);
	if (afterLeft < cols) return { column: 1 + afterLeft, row: 1 };
	const afterTop = afterLeft - cols;
	return { column: cols, row: 2 + afterTop };
}

/** Choose an adaptive perimeter (cols+rows=16) from the container aspect ratio. */
export function boardDimensions(aspect: number): { cols: number; rows: number } {
	if (aspect >= 1.18) return { cols: 10, rows: 6 };
	if (aspect <= 0.82) return { cols: 6, rows: 10 };
	return { cols: 8, rows: 8 };
}
