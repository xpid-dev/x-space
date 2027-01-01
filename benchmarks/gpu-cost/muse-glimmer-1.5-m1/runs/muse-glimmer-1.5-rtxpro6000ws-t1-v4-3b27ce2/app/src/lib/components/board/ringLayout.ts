export interface GridCell {
	row: number;
	col: number;
}

export interface RingLayout {
	cols: number;
	rows: number;
	/** positions[ringIndex] = grid cell (1-based row/col) for that space. */
	positions: GridCell[];
}

/**
 * Perimeter geometry for the 28-space ring.
 *
 * The four corners are equally spaced — 7 steps apart (0 Earth, 7 Wormhole
 * Alpha, 14 Black Hole, 21 Wormhole Beta) — and each side of a rectangular
 * perimeter has exactly `side - 1` steps between its two corners. So every
 * side must have 8 cells, which forces an 8×8 grid: any other `cols`/`rows`
 * (e.g. 10×6 on a wide desktop) puts indices 7 and 21 on edges instead of
 * corners. The grid still fills the viewport (Board stretches it to 100%),
 * so the board adapts in size, just not in topology. `width`/`height` are
 * accepted for API compatibility and intentionally ignored.
 *
 * Traversal: bottom row right→left (0..7), left column bottom→top (8..13),
 * top row left→right (14..21), right column top→bottom (22..27).
 */
export function ringLayout(_width: number, _height: number): RingLayout {
	void _width;
	void _height;
	const cols = 8;
	const rows = 8;
	const positions: GridCell[] = [];

	// Bottom row: right → left (indices 0 .. 7).
	for (let col = cols; col >= 1; col -= 1) positions.push({ row: rows, col });
	// Left column: bottom → top, excluding both corners (rows 7 .. 2).
	for (let row = rows - 1; row >= 2; row -= 1) positions.push({ row, col: 1 });
	// Top row: left → right (indices 14 .. 21).
	for (let col = 1; col <= cols; col += 1) positions.push({ row: 1, col });
	// Right column: top → bottom, excluding corners (rows 2 .. 7).
	for (let row = 2; row <= rows - 1; row += 1) positions.push({ row, col: cols });

	return { cols, rows, positions };
}
