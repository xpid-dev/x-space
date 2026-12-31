/**
 * View-only board geometry: maps the canonical 28-index ring onto adaptive
 * pixel rectangles for any board aspect ratio. The engine never sees this —
 * the reference topology (corners at 0/7/14/21, six spaces per side) is a
 * rendering choice, not a rule constraint.
 */

export interface Rect {
	x: number;
	y: number;
	w: number;
	h: number;
}

export interface BoardLayout {
	/** Board-local pixel rect per ring index 0–27. */
	tiles: Rect[];
	/** Reserved center void for the Command Deck. */
	center: Rect;
	corner: number;
	/** Uniform ship token edge length (px). */
	tokenSize: number;
}

const CORNER_RATIO_WIDE = 0.16;
const CORNER_RATIO_NARROW = 0.135;
const NARROW_BREAKPOINT = 560;
const MIN_CORNER = 40;
const MAX_CORNER = 150;

function clamp(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value));
}

/**
 * Compute the adaptive perimeter layout. Corners stay square; the six side
 * tracks stretch to fill the container, so landscape boards get wide short
 * tiles and portrait boards get tall narrow ones.
 */
export function computeLayout(width: number, height: number): BoardLayout {
	const ratio = width < NARROW_BREAKPOINT ? CORNER_RATIO_NARROW : CORNER_RATIO_WIDE;
	const corner = clamp(Math.min(width, height) * ratio, MIN_CORNER, MAX_CORNER);
	const sideW = (width - 2 * corner) / 6;
	const sideH = (height - 2 * corner) / 6;
	const tiles: Rect[] = Array.from({ length: 28 }, () => ({ x: 0, y: 0, w: 0, h: 0 }));

	// South edge (bottom): 0 bottom-right corner, 1–6 right → left, 7 bottom-left.
	tiles[0] = { x: width - corner, y: height - corner, w: corner, h: corner };
	for (let i = 1; i <= 6; i++) {
		tiles[i] = { x: width - corner - i * sideW, y: height - corner, w: sideW, h: corner };
	}
	tiles[7] = { x: 0, y: height - corner, w: corner, h: corner };
	// West edge: 8–13 bottom → top, 14 top-left corner.
	for (let j = 0; j <= 5; j++) {
		tiles[8 + j] = { x: 0, y: height - corner - (j + 1) * sideH, w: corner, h: sideH };
	}
	tiles[14] = { x: 0, y: 0, w: corner, h: corner };
	// North edge (top): 15–20 left → right, 21 top-right corner.
	for (let j = 0; j <= 5; j++) {
		tiles[15 + j] = { x: corner + j * sideW, y: 0, w: sideW, h: corner };
	}
	tiles[21] = { x: width - corner, y: 0, w: corner, h: corner };
	// East edge: 22–27 top → bottom (27 sits adjacent to Earth at 0).
	for (let j = 0; j <= 5; j++) {
		tiles[22 + j] = { x: width - corner, y: corner + j * sideH, w: corner, h: sideH };
	}

	// Ship tokens must never overlap inside a shared 2×2 docking bay, so the
	// uniform token edge is clamped against the smallest bay slot on the board.
	// bayRect derives slots as half of clamp(min(tile.w, tile.h) * 0.4, 10, 48);
	// the smallest per-tile unit across the ring is min(sideW, sideH, corner).
	const minTileUnit = Math.min(sideW, sideH, corner);
	const minSlotEdge = clamp(minTileUnit * 0.4, 10, 48) / 2;
	const tokenCandidate = clamp(Math.min(sideW, sideH) * 0.3, 9, 24);

	return {
		tiles,
		center: { x: corner, y: corner, w: width - 2 * corner, h: height - 2 * corner },
		corner,
		tokenSize: Math.min(tokenCandidate, minSlotEdge),
	};
}

/** The 2×2 docking bay inside a tile (bottom-right, square). */
export function bayRect(tile: Rect): Rect {
	const pad = Math.max(2, tile.w * 0.05);
	const s = clamp(Math.min(tile.w, tile.h) * 0.4, 10, 48);
	return { x: tile.x + tile.w - s - pad, y: tile.y + tile.h - s - pad, w: s, h: s };
}

/** Docking slot for a player (0–3) within a tile's bay — never overlaps. */
export function slotRect(playerId: number, tile: Rect): Rect {
	const bay = bayRect(tile);
	const half = bay.w / 2;
	return {
		x: bay.x + (playerId % 2) * half,
		y: bay.y + Math.floor(playerId / 2) * half,
		w: half,
		h: half,
	};
}

/** Resting top-left position (board-local px) for a token on a tile. */
export function restPosition(
	layout: BoardLayout,
	playerId: number,
	tileIndex: number,
): { x: number; y: number } {
	const tile = layout.tiles[tileIndex];
	if (!tile) throw new Error(`Board tile out of range: ${tileIndex}`);
	const slot = slotRect(playerId, tile);
	const size = layout.tokenSize;
	return {
		x: slot.x + (slot.w - size) / 2,
		y: slot.y + (slot.h - size) / 2,
	};
}
