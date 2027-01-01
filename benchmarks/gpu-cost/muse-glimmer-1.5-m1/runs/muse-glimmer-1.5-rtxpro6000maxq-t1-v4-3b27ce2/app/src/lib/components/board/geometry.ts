/**
 * View-layer perimeter geometry. The engine ring order is fixed (0–27);
 * these helpers only map ring indices onto a rectangular CSS grid.
 * Bottom row right→left, then left column up, top row left→right, then
 * right column down (clockwise). Perimeter tiles = 2*(cols+rows)-4 = 28,
 * so cols+rows must be 16.
 */

export interface GridCell {
	/** 1-based CSS grid row. */
	row: number;
	/** 1-based CSS grid column. */
	col: number;
}

export function perimeterCell(index: number, cols: number, rows: number): GridCell {
	if (index < 0 || index > 27) throw new RangeError(`Ring index out of range: ${index}`);
	if (cols + rows !== 16) throw new RangeError(`cols + rows must be 16, got ${cols}+${rows}`);
	if (index < cols) {
		// Bottom edge, right -> left.
		return { row: rows, col: cols - index };
	}
	if (index < cols + rows - 1) {
		// Left edge, bottom-1 -> top corner.
		return { row: rows - 1 - (index - cols), col: 1 };
	}
	if (index < 2 * cols + rows - 2) {
		// Top edge, left corner -> right corner.
		return { row: 1, col: 1 + (index - (cols + rows - 2)) };
	}
	// Right edge, top-1 -> bottom-1.
	return { row: 2 + (index - (2 * cols + rows - 2)), col: cols };
}

/** Landscape gets a 10×6 loop, portrait a 6×10 loop (wider tiles for names),
 * and near-square screens keep the 8×8 loop. */
export function chooseGeometry(aspect: number): { cols: number; rows: number } {
	if (aspect >= 1.25) return { cols: 10, rows: 6 };
	if (aspect < 0.85) return { cols: 6, rows: 10 };
	return { cols: 8, rows: 8 };
}
