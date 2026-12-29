/**
 * View-layer ring topology (the engine stays geometry-agnostic).
 *
 * The 28-space ring maps onto an 8×8 grid: corners at (7,7)=0, (7,0)=7,
 * (0,0)=14, (0,7)=21; each side carries 6 tiles between corners. Rows/cols
 * are 0-indexed with row 0 at the top.
 */

export const GRID_SIZE = 8;
/** Spaces per side segment: corner + 6 side tiles. */
const SIDE_SPAN = 7;

export interface GridPos {
	readonly row: number;
	readonly col: number;
}

export function tileGrid(index: number): GridPos {
	const side = Math.floor(index / SIDE_SPAN);
	const p = index % SIDE_SPAN;
	if (p === 0) {
		// Corners: 0 → (7,7) bottom-right, 7 → (7,0) bottom-left,
		// 14 → (0,0) top-left, 21 → (0,7) top-right (docs/1-overview.md §2).
		// Sides 0 and 3 end on the right column; sides 1 and 2 on the left.
		const col = side === 0 || side === 3 ? GRID_SIZE - 1 : 0;
		return { row: side < 2 ? GRID_SIZE - 1 : 0, col };
	}
	switch (side) {
		case 0:
			return { row: GRID_SIZE - 1, col: GRID_SIZE - 1 - p }; // bottom edge, right → left
		case 1:
			return { row: GRID_SIZE - 1 - p, col: 0 }; // left edge, bottom → top
		case 2:
			return { row: 0, col: p }; // top edge, left → right
		default:
			return { row: p, col: GRID_SIZE - 1 }; // right edge, top → bottom
	}
}

export type InnerEdge = "top" | "bottom" | "left" | "right" | "corner";

/** Which tile edge faces the board center (where the color band sits). */
export function innerEdge(pos: GridPos): InnerEdge {
	const extremeRow = pos.row === 0 || pos.row === GRID_SIZE - 1;
	const extremeCol = pos.col === 0 || pos.col === GRID_SIZE - 1;
	if (extremeRow && extremeCol) return "corner";
	if (pos.row === GRID_SIZE - 1) return "top";
	if (pos.row === 0) return "bottom";
	if (pos.col === 0) return "right";
	return "left";
}

/**
 * Token sub-grid geometry, as fractions of a tile: the 2×2 slot region sits
 * below the name strip (54%–96% of tile height, 8%–92% of tile width).
 * Tile.svelte positions its slot dots with the same constants — keep in sync
 * with .tile-slots / .tile-body in board.css.
 *
 * The band starts at 54%, below the tile's vertical center line, so a ship
 * disc never rises over a tile's center: TokenLayer sizes the disc at
 * 0.74 × min(0.42×tileW, 0.27×tileH) ≤ 0.20 × tileHeight (radius ≈ 0.10),
 * and the top-row slot center is 0.75×0.54 + 0.24 = 0.645, putting the disc
 * top at ≈ 0.545 > 0.50. Seated ships — and the tile-by-tile flight, which
 * follows the seated positions — therefore never cover a tile's center point
 * (M8 PROBE-1: a decorative overlay sweeping tile centers reads as occlusion
 * to spatial audits and to players watching where a ship landed).
 */
export const SLOT_REGION = { left: 0.08, right: 0.92, top: 0.54, bottom: 0.96 } as const;
export const SLOT_OFFSETS: readonly (readonly [number, number])[] = [
	[0, 0],
	[0, 1],
	[1, 0],
	[1, 1],
];

/** Tile center in board percentages (ignores token slots) — effect anchors. */
export function tileCenter(index: number): { left: number; top: number } {
	const { row, col } = tileGrid(index);
	const cell = 100 / GRID_SIZE;
	return { left: (col + 0.5) * cell, top: (row + 0.5) * cell };
}

/** Slot center in board percentages (board fills the viewport; tile = 12.5%).
 *  Every tile shares one band (SLOT_REGION.top ≥ 0.54 keeps discs below the
 *  tile center line — corner label strips have room at 54% too). Keep in sync
 *  with .tile-slots in board.css. */
export function tokenCenter(index: number, slot: number): { left: number; top: number } {
	const { row, col } = tileGrid(index);
	const [dr, dc] = SLOT_OFFSETS[slot % SLOT_OFFSETS.length];
	const cell = 100 / GRID_SIZE;
	const cx = SLOT_REGION.left + (dc + 0.5) * ((SLOT_REGION.right - SLOT_REGION.left) / 2);
	const cy = SLOT_REGION.top + (dr + 0.5) * ((SLOT_REGION.bottom - SLOT_REGION.top) / 2);
	return { left: (col + cx) * cell, top: (row + cy) * cell };
}
