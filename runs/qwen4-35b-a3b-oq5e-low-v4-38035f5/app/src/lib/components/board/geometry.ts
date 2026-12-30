/**
 * Adaptive perimeter geometry — pure view-layer math (no Svelte, no DOM).
 *
 * The 28-space ring topology is invariant: every edge carries exactly 8 cells and the
 * clockwise order 0→27 is fixed. The *rendered* grid adapts to the screen aspect: among
 * all (cols, rows) grids whose perimeter holds exactly 28 cells (cols + rows = 16), we
 * pick the one whose cells are closest to square for the container's aspect ratio, so a
 * landscape desktop gets a wide ring with readable plates and a phone gets a tall ring.
 */

export interface RingGeometry {
	readonly cols: number;
	readonly rows: number;
}

/** All perimeter grids holding exactly 2( cols + rows ) − 4 = 28 cells. */
const CANDIDATES: readonly RingGeometry[] = [
	{ cols: 10, rows: 6 },
	{ cols: 9, rows: 7 },
	{ cols: 8, rows: 8 },
	{ cols: 7, rows: 9 },
	{ cols: 6, rows: 10 },
	{ cols: 5, rows: 11 },
];

/** Pick the ring grid whose cells come closest to square for a container of `aspect` (w/h). */
export function ringGeometryFor(aspect: number): RingGeometry {
	if (!Number.isFinite(aspect) || aspect <= 0) {
		return { cols: 8, rows: 8 };
	}
	let best = CANDIDATES[0] ?? { cols: 8, rows: 8 };
	let bestScore = Number.POSITIVE_INFINITY;
	for (const candidate of CANDIDATES) {
		// Cell aspect = (width/cols) / (height/rows) = aspect * rows / cols; ideal is 1.
		const cellAspect = (aspect * candidate.rows) / candidate.cols;
		const score = Math.abs(Math.log(cellAspect));
		if (score < bestScore) {
			bestScore = score;
			best = candidate;
		}
	}
	return best;
}

export interface CellPlacement {
	/** 1-based CSS grid column. */
	readonly col: number;
	/** 1-based CSS grid row. */
	readonly row: number;
}

/**
 * Map a ring index to its grid cell, clockwise on screen from Earth at the bottom-right:
 * bottom edge right→left, left edge bottom→top, top edge left→right, right edge top→bottom.
 * Works for any candidate grid (the reference 8×8 puts the mechanical corners on-grid).
 */
export function cellFor(index: number, cols: number, rows: number): CellPlacement {
	const ring = ((index % 28) + 28) % 28;
	if (ring < cols) {
		// Bottom edge, right → left (spaces 0 … cols−1).
		return { col: cols - ring, row: rows };
	}
	if (ring < cols + rows - 2) {
		// Left edge, bottom → top (spaces cols … cols+rows−3).
		return { col: 1, row: rows - (ring - cols) - 1 };
	}
	if (ring < 2 * cols + rows - 2) {
		// Top edge, left → right (spaces cols+rows−2 … 2cols+rows−3).
		return { col: ring - (cols + rows - 2) + 1, row: 1 };
	}
	// Right edge, top → bottom (spaces 2cols+rows−2 … 27).
	return { col: cols, row: ring - (2 * cols + rows - 2) + 2 };
}

export interface StreakGeometry {
	/** Anchor of the streak bar — the origin tile's cell centre, in board pixels. */
	readonly left: number;
	readonly top: number;
	/** Rotation of the bar toward the destination tile, radians. */
	readonly angle: number;
	/** Origin→destination distance in board pixels. */
	readonly length: number;
}

/**
 * Pixel-anchored geometry for the wormhole warp streak (M5 REV-1, docs/6-milestone-
 * graphics.md §3): a luminous violet-cyan bar across the board axis from one
 * wormhole cell to the other. Cell centres are board fractions `(cell − 0.5) / count`;
 * grid gaps/padding are ignored (≤ ~10px on a ≥ 400px board — negligible for a glow
 * line). Pure and deterministic for Vitest.
 */
export function streakGeometry(
	from: number,
	to: number,
	cols: number,
	rows: number,
	widthPx: number,
	heightPx: number,
): StreakGeometry {
	const a = cellFor(from, cols, rows);
	const b = cellFor(to, cols, rows);
	const ax = ((a.col - 0.5) / cols) * widthPx;
	const ay = ((a.row - 0.5) / rows) * heightPx;
	const dx = ((b.col - 0.5) / cols) * widthPx - ax;
	const dy = ((b.row - 0.5) / rows) * heightPx - ay;
	return { left: ax, top: ay, angle: Math.atan2(dy, dx), length: Math.hypot(dx, dy) };
}

/** Interior void rectangle (1-based grid line bounds) reserved for the Command Deck. */
export function centerVoid(
	cols: number,
	rows: number,
): {
	colStart: number;
	colSpan: number;
	rowStart: number;
	rowSpan: number;
} {
	return { colStart: 2, colSpan: cols - 2, rowStart: 2, rowSpan: rows - 2 };
}
