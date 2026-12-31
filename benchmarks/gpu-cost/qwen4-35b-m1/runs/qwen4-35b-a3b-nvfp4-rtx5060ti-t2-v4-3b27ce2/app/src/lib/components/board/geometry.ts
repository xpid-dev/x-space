/**
 * Adaptive perimeter geometry (view layer only — the engine never sees it).
 *
 * The 28-space ring maps onto a W×H cell grid where the perimeter holds
 * exactly 28 cells: 2W + 2H − 4 = 28 → W + H = 16. The pair is chosen from
 * the container aspect ratio so tiles stay near-square on any screen
 * (landscape desktop gets a wide 10×6 ring, phones a tall 6×10 ring, square
 * windows the reference 8×8). Ring order is fixed clockwise from the
 * bottom-right; corner spaces are rule landmarks, not geometric corners —
 * docs/1-overview.md §2 makes the square layout reference, not a constraint.
 */

export interface BoardGeometry {
	readonly cols: number;
	readonly rows: number;
	/** Grid cell for a ring index (1-based row/col for CSS grid placement). */
	cellOf(index: number): { row: number; col: number };
}

const PERIMETER_CELLS = 28;
const MIN_COLS = 5;
const MAX_COLS = 11;

function cellAt(index: number, cols: number, rows: number): { row: number; col: number } {
	// Bottom row (leftwards from bottom-right): indices 0 .. cols-1.
	if (index < cols) {
		return { row: rows, col: cols - index };
	}
	// Left column (upwards): indices cols .. cols + rows - 3.
	if (index < cols + rows - 2) {
		return { row: rows - 1 - (index - cols), col: 1 };
	}
	// Top row (rightwards incl. both top corners): next cols cells.
	if (index < cols + rows - 2 + cols) {
		return { row: 1, col: index - (cols + rows - 2) + 1 };
	}
	// Right column (downwards, excl. corners): the remaining cells.
	return { row: index - (cols + rows - 2 + cols) + 2, col: cols };
}

export function computeGeometry(width: number, height: number): BoardGeometry {
	const safeWidth = Math.max(width, 1);
	const safeHeight = Math.max(height, 1);
	const aspect = safeWidth / safeHeight;
	const cols = Math.min(MAX_COLS, Math.max(MIN_COLS, Math.round((16 * aspect) / (1 + aspect))));
	const rows = 16 - cols;
	if (rows < 3 || 2 * cols + 2 * rows - 4 !== PERIMETER_CELLS) {
		throw new RangeError(`Degenerate board geometry: ${cols}x${rows}`);
	}
	return { cols, rows, cellOf: (index: number) => cellAt(index, cols, rows) };
}
