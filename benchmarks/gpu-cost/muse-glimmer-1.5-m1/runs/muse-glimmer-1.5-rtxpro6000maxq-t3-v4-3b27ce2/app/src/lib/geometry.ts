/** Adaptive perimeter geometry (view layer only). cols + rows = 16 keeps 28 perimeter cells. */
export interface GridShape {
	cols: number;
	rows: number;
}

export function pickShape(aspect: number): GridShape {
	if (aspect >= 1.35) return { cols: 11, rows: 5 };
	if (aspect >= 1.05) return { cols: 9, rows: 7 };
	if (aspect >= 0.85) return { cols: 8, rows: 8 };
	if (aspect >= 0.7) return { cols: 7, rows: 9 };
	return { cols: 6, rows: 10 };
}

/** Ring index (0 = bottom-right, clockwise) -> 0-based grid {row, col}. */
export function ringPosition(
	index: number,
	cols: number,
	rows: number,
): { row: number; col: number } {
	if (index < cols) return { row: rows - 1, col: cols - 1 - index };
	const leftStart = cols;
	if (index < leftStart + rows - 1) return { row: rows - 2 - (index - leftStart), col: 0 };
	const topStart = leftStart + rows - 1;
	if (index < topStart + cols - 1) return { row: 0, col: index - topStart + 1 };
	const rightStart = topStart + cols - 2;
	return { row: 1 + (index - rightStart - 1), col: cols - 1 };
}
