/**
 * Pure adaptive board geometry (view layer, zero Svelte imports).
 *
 * The 28-space ring maps onto a perimeter grid whose dimensions adapt to the
 * viewport aspect ratio (cols + rows = 16 so the perimeter holds exactly 28
 * cells): landscape desktop gets a wide 10×6 ring, phone portrait a tall 6×10
 * ring, and near-square windows the 8×8 reference topology.
 *
 * Ring → cell walk (ring direction, starting at the bottom-right corner):
 *   bottom edge right→left (cols cells) → left edge bottom→top (rows-1) →
 *   top edge left→right (cols-1) → right edge top→bottom (rows-2).
 * Ring indices 0/7/14/21 are the rule corners; on the square topology they
 * land on the grid corners (bottom-right/bottom-left/top-left/top-right).
 */

export interface BoardGeometry {
	readonly cols: number;
	readonly rows: number;
}

export interface Cell {
	readonly row: number;
	readonly col: number;
}

export const RING_LENGTH = 28;

/** Landscape / square / portrait perimeter grids (cols + rows = 16). */
export function chooseGeometry(width: number, height: number): BoardGeometry {
	const safeHeight = Math.max(1, height);
	const aspect = Math.max(1, width) / safeHeight;
	if (aspect >= 1.3) return { cols: 10, rows: 6 };
	if (aspect <= 0.77) return { cols: 6, rows: 10 };
	return { cols: 8, rows: 8 };
}

/** Map a ring index (0–27) to a grid cell for the given geometry. */
export function ringToCell(ringIndex: number, geometry: BoardGeometry): Cell {
	const { cols, rows } = geometry;
	const q = ((ringIndex % RING_LENGTH) + RING_LENGTH) % RING_LENGTH;
	if (q < cols) {
		// Bottom edge, right → left. q=0 is the bottom-right corner (Earth).
		return { row: rows - 1, col: cols - 1 - q };
	}
	if (q < cols + rows - 1) {
		// Left edge, bottom → top (excluding the bottom-left corner).
		return { row: rows - 2 - (q - cols), col: 0 };
	}
	if (q < 2 * cols + rows - 2) {
		// Top edge, left → right (excluding the top-left corner).
		return { row: 0, col: q - cols - rows + 2 };
	}
	// Right edge, top → bottom (excluding both corners).
	return { row: q - 2 * cols - rows + 3, col: cols - 1 };
}

/** Percentage center of a cell within the board grid (for the flight overlay). */
export function cellCenterPercent(
	geometry: BoardGeometry,
	cell: Cell,
): { left: number; top: number } {
	return {
		left: ((cell.col + 0.5) / geometry.cols) * 100,
		top: ((cell.row + 0.5) / geometry.rows) * 100,
	};
}

/** True when the ring index is one of the four rule corners. */
export function isCorner(ringIndex: number): boolean {
	return ringIndex % 7 === 0;
}
