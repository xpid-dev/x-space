export interface GridCell {
	col: number;
	row: number;
}

export interface BoardLayout {
	cols: number;
	rows: number;
	cells: readonly GridCell[];
}

/** cols+rows must be 16 so the perimeter holds exactly 28 cells. */
export function perimeterLayout(cols: number, rows: number): BoardLayout {
	if (cols + rows !== 16 || cols < 4 || rows < 4) {
		throw new RangeError(`perimeterLayout needs cols+rows=16 and >=4 each (got ${cols}x${rows})`);
	}
	const cells: GridCell[] = [];
	for (let i = 0; i < cols; i++) cells.push({ col: cols - 1 - i, row: rows - 1 }); // bottom, right -> left
	for (let k = 0; k < rows - 1; k++) cells.push({ col: 0, row: rows - 2 - k }); // left, bottom -> top (incl. top-left)
	for (let k = 0; k < cols - 1; k++) cells.push({ col: 1 + k, row: 0 }); // top, left -> right (incl. top-right)
	for (let k = 0; k < rows - 2; k++) cells.push({ col: cols - 1, row: 1 + k }); // right, top -> bottom
	return { cols, rows, cells };
}

export function layoutForAspect(aspect: number): BoardLayout {
	if (aspect >= 1.25) return perimeterLayout(10, 6);
	if (aspect >= 0.85) return perimeterLayout(8, 8);
	return perimeterLayout(6, 10);
}
