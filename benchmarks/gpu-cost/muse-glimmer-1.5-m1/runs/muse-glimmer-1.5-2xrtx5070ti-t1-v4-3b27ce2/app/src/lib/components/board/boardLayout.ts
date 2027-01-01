/**
 * Adaptive perimeter geometry. The ring walk is always 28 tiles in order
 * 0..27 (bottom edge right->left, left edge up, top edge left->right,
 * right edge down). For any cols x rows grid with cols + rows = 16 the
 * perimeter holds exactly 2*cols + 2*rows - 4 = 28 cells, so the board
 * can reflow to the viewport while ring order stays a rules invariant.
 * Grid corners are not special spaces on non-square geometries.
 */
export interface GridSize {
	cols: number;
	rows: number;
}

export interface CellPosition {
	col: number; // 0-indexed
	row: number; // 0-indexed
}

export function tilePosition(index: number, cols: number, rows: number): CellPosition {
	if (!Number.isInteger(index) || index < 0 || index > 27) {
		throw new RangeError(`Tile index out of range: ${String(index)}`);
	}
	// Bottom edge: right -> left, row = rows - 1
	if (index < cols) return { col: cols - 1 - index, row: rows - 1 };
	// Left edge: bottom -> top (bottom-left corner already counted)
	if (index < cols + rows - 1) {
		const j = index - (cols - 1); // 1..rows-1
		return { col: 0, row: rows - 1 - j };
	}
	// Top edge: left -> right
	if (index < 2 * cols + rows - 2) {
		const j = index - (cols + rows - 2); // 1..cols-1
		return { col: j, row: 0 };
	}
	// Right edge: top -> bottom (top-right corner already counted)
	const j = index - (2 * cols + rows - 3); // 1..rows-2
	return { col: cols - 1, row: j };
}

/** Pick a perimeter grid for a container size; always cols + rows = 16. */
export function chooseGrid(width: number, height: number): GridSize {
	if (width <= 0 || height <= 0) return { cols: 8, rows: 8 };
	const aspect = width / height;
	if (aspect >= 1.4) return { cols: 10, rows: 6 };
	if (aspect >= 1.0) return { cols: 8, rows: 8 };
	return { cols: 5, rows: 11 };
}

/** 1-based grid-line span for the reserved center (Command Deck) region. */
export function interiorSpan({ cols, rows }: GridSize): {
	colStart: number;
	colSpan: number;
	rowStart: number;
	rowSpan: number;
} {
	return { colStart: 2, colSpan: cols - 2, rowStart: 2, rowSpan: rows - 2 };
}
