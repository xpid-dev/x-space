/**
 * View-layer board geometry (pure, DOM-free, unit-tested).
 *
 * The 28-space ring is a fixed clockwise cycle with corners at ring indices
 * 0/7/14/21 — rendered geometry adapts to the viewport (DESIGN-BRIEF §5/§8).
 * Grid choices satisfy `cols + rows === 16` so the rectangular ring perimeter
 * holds exactly 28 cells: 10×6 landscape, 8×8 square, 6×10 portrait. Earth
 * (0) always sits at the bottom-right corner and the Black Hole (14) at the
 * top-left; the wormhole pair stays on opposing sides.
 */

export interface GridCell {
	readonly col: number;
	readonly row: number;
}

export interface GridSpec {
	readonly cols: number;
	readonly rows: number;
}

/** Landscape → wide perimeter, square → 8×8, portrait → tall perimeter. */
export function chooseGrid(aspect: number): GridSpec {
	if (aspect >= 1.15) {
		return { cols: 10, rows: 6 };
	}
	if (aspect <= 0.9) {
		return { cols: 6, rows: 10 };
	}
	return { cols: 8, rows: 8 };
}

/**
 * Clockwise ring placement starting at the bottom-right corner: bottom edge
 * right→left, up the left edge, top edge left→right, down the right edge.
 * Requires `cols + rows === 16` (yields exactly 28 cells).
 */
export function ringCells(cols: number, rows: number): GridCell[] {
	if (cols + rows !== 16) {
		throw new Error(`ring grid must satisfy cols + rows === 16 (got ${cols}×${rows})`);
	}
	const cells: GridCell[] = [];
	for (let i = 0; i < cols; i += 1) {
		cells.push({ col: cols - 1 - i, row: rows - 1 });
	}
	for (let i = 0; i < rows - 1; i += 1) {
		cells.push({ col: 0, row: rows - 2 - i });
	}
	for (let i = 0; i < cols - 1; i += 1) {
		cells.push({ col: 1 + i, row: 0 });
	}
	for (let i = 0; i < rows - 2; i += 1) {
		cells.push({ col: cols - 1, row: 1 + i });
	}
	return cells;
}

/**
 * Heading rotation (degrees) for a ship traveling from `cells[i]` toward
 * `cells[i + 1]`. Ship art faces "up"; 0° means travel toward the top edge.
 */
export function ringHeadings(cells: readonly GridCell[]): number[] {
	const headings: number[] = [];
	for (let i = 0; i < cells.length; i += 1) {
		const from = cells[i];
		const to = cells[(i + 1) % cells.length];
		if (!from || !to) {
			throw new Error("ringCells must contain 28 cells");
		}
		const dx = to.col - from.col;
		const dy = to.row - from.row;
		// atan2 in screen coords, rotated so "up" travel reads 0°.
		headings.push((Math.atan2(dy, dx) * 180) / Math.PI + 90);
	}
	return headings;
}

/** Token docking bay as fractions of a tile's width/height (mirrors Tile.svelte .tile-bay). */
export const TOKEN_BAY = { cx: 0.5, cy: 0.81, w: 0.66, h: 0.32 } as const;

/**
 * Offset (fractions of tile w/h) of a 2×2 docking slot from the tile center.
 * Slot 0 top-left, 1 top-right, 2 bottom-left, 3 bottom-right.
 */
export function tokenSlotOffset(slot: number): { dx: number; dy: number } {
	const col = slot % 2;
	const row = Math.floor(slot / 2);
	return {
		dx: TOKEN_BAY.cx - 0.5 + (col === 0 ? -0.25 : 0.25) * TOKEN_BAY.w,
		dy: TOKEN_BAY.cy - 0.5 + (row === 0 ? -0.25 : 0.25) * TOKEN_BAY.h,
	};
}

/** Board-relative center (percent) of a ring cell. */
export function tileCenterPercent(cell: GridCell, spec: GridSpec): { x: number; y: number } {
	return {
		x: ((cell.col + 0.5) / spec.cols) * 100,
		y: ((cell.row + 0.5) / spec.rows) * 100,
	};
}
