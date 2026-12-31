/**
 * Adaptive perimeter geometry (view layer, pure math).
 *
 * The board is the canonical 28-cell clockwise ring with corners pinned at
 * ring indices 0 (bottom-right), 7 (bottom-left), 14 (top-left), 21
 * (top-right). The reference topology is the 8×8 grid (2·(8+8)−4 = 28 cells,
 * six non-corner spaces per side); adaptive screens keep that topology but
 * stretch cell aspect ratios so the board fills any viewport — landscape
 * desktop gets wide cells, phones get tall ones. Rows/cols are 0-indexed from
 * the top-left; ring order is clockwise (bottom edge travels right→left).
 */

export const GRID_SIZE = 8;
export const RING_SIZE = 28;
/** Must mirror `.tile-grid` CSS: 1px inner padding + 1px track gap. */
export const GRID_PAD = 1;
export const GRID_GAP = 1;

export interface CellRect {
	x: number;
	y: number;
	w: number;
	h: number;
}

export interface Point {
	x: number;
	y: number;
}

/** Fractional (0–1) center of a player's dock slot inside the 2×2 bay. */
export interface DockSlot {
	fx: number;
	fy: number;
}

/** Canonical 2×2 docking-bay slot centers (single source for geometry + tile art).
 *  Rows sit in the bottom 32% of the cell; row spacing (0.20·cellH) never drops
 *  below the token diameter (0.20·min(cellW, cellH)), so four ships never overlap. */
export const DOCK_SLOTS: readonly DockSlot[] = [
	{ fx: 0.25, fy: 0.68 },
	{ fx: 0.75, fy: 0.68 },
	{ fx: 0.25, fy: 0.88 },
	{ fx: 0.75, fy: 0.88 },
];

export interface BoardGeometry {
	width: number;
	height: number;
	cellW: number;
	cellH: number;
	/** Compact tiles (phone-class cells): shrink labels, keep index + emblem. */
	compact: boolean;
	tokenSize: number;
	cellRect(index: number): CellRect;
	cellCenter(index: number): Point;
	/** Center of dock slot `slot` (0–3) inside cell `index`. */
	dockCenter(index: number, slot: number): Point;
}

/** Map a canonical ring index to its grid cell (row, col), corners included. */
export function ringToGrid(index: number): { row: number; col: number } {
	const normalized = ((index % RING_SIZE) + RING_SIZE) % RING_SIZE;
	if (normalized <= 7) {
		// Bottom edge, travelling left from Earth (0) to Wormhole Alpha (7).
		return { row: GRID_SIZE - 1, col: GRID_SIZE - 1 - normalized };
	}
	if (normalized <= 14) {
		// Left edge, travelling up from Wormhole Alpha (7) to Black Hole (14).
		return { row: 14 - normalized, col: 0 };
	}
	if (normalized <= 21) {
		// Top edge, travelling right from Black Hole (14) to Wormhole Beta (21).
		return { row: 0, col: normalized - 14 };
	}
	// Right edge, travelling down from Wormhole Beta (21) back to Earth (0).
	return { row: normalized - 21, col: GRID_SIZE - 1 };
}

/** Compute adaptive cell metrics for a board root box of `width`×`height` px.
 *  Mirrors the `.tile-grid` CSS exactly: 1fr tracks with `gap`, inside 1px
 *  padding — so token/FX coordinates land on rendered tiles pixel-for-pixel. */
export function computeGeometry(width: number, height: number): BoardGeometry {
	const innerW = width - 2 * GRID_PAD - (GRID_SIZE - 1) * GRID_GAP;
	const innerH = height - 2 * GRID_PAD - (GRID_SIZE - 1) * GRID_GAP;
	const cellW = innerW / GRID_SIZE;
	const cellH = innerH / GRID_SIZE;
	const compact = cellW < 64 || cellH < 52;
	const tokenSize = Math.min(Math.max(Math.min(cellW, cellH) * 0.19, 10), 24);

	function cellRect(index: number): CellRect {
		const { row, col } = ringToGrid(index);
		return {
			x: GRID_PAD + col * (cellW + GRID_GAP),
			y: GRID_PAD + row * (cellH + GRID_GAP),
			w: cellW,
			h: cellH,
		};
	}

	function cellCenter(index: number): Point {
		const rect = cellRect(index);
		return { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
	}

	function dockCenter(index: number, slot: number): Point {
		const rect = cellRect(index);
		const normalized = ((slot % 4) + 4) % 4;
		const dock = DOCK_SLOTS[normalized];
		if (!dock) {
			throw new Error(`Invalid dock slot: ${slot}`);
		}
		return { x: rect.x + rect.w * dock.fx, y: rect.y + rect.h * dock.fy };
	}

	return { width, height, cellW, cellH, compact, tokenSize, cellRect, cellCenter, dockCenter };
}
