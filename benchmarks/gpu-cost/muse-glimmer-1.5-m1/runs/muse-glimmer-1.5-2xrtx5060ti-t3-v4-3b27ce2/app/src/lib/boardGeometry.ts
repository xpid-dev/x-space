/** View-layer ring -> CSS grid mapping (clockwise, 8x8 cells, cells stretch to fill viewport). */

export interface GridCell {
	/** 1-based CSS grid column. */
	col: number;
	/** 1-based CSS grid row. */
	row: number;
}

export function gridPosition(index: number): GridCell {
	if (!Number.isInteger(index) || index < 0 || index > 27) {
		throw new RangeError(`Board index out of range: ${index}`);
	}
	if (index <= 7) return { col: 8 - index, row: 8 }; // bottom row, right -> left
	if (index <= 13) return { col: 1, row: 15 - index }; // left column, bottom -> top
	if (index <= 21) return { col: index - 13, row: 1 }; // top row, left -> right
	return { col: 8, row: index - 20 }; // right column, top -> bottom
}

/** Steps the ship visits from `from` advancing `total` spaces, excluding `from`, including the landing. */
export function stepPath(from: number, total: number): number[] {
	const path: number[] = [];
	for (let step = 1; step <= total; step++) path.push((from + step) % 28);
	return path;
}
