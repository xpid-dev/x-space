export interface GridCell {
	row: number;
	col: number;
}

export interface BoardDims {
	cols: number;
	rows: number;
}

/** Ring invariant: cols + rows = 16 gives a 28-cell perimeter. */
export function dimsForAspect(width: number, height: number): BoardDims {
	if (width >= height * 1.25) return { cols: 10, rows: 6 };
	if (height >= width * 1.25) return { cols: 6, rows: 10 };
	return { cols: 8, rows: 8 };
}

/**
 * Ring index → 0-based grid cell. Clockwise from bottom-right:
 * bottom row right→left (0 at bottom-right), left column upward,
 * top row left→right, right column downward.
 */
export function positionFor(index: number, dims: BoardDims): GridCell {
	const { cols, rows } = dims;
	if (index < cols) return { row: rows - 1, col: cols - 1 - index };
	const left = index - cols;
	if (left < rows - 1) return { row: rows - 2 - left, col: 0 };
	const top = left - (rows - 1);
	if (top < cols - 1) return { row: 0, col: 1 + top };
	const right = top - (cols - 1);
	return { row: 1 + right, col: cols - 1 };
}
