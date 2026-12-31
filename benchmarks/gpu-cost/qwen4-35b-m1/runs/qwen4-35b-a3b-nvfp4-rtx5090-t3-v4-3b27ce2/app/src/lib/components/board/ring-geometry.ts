/**
 * Adaptive perimeter geometry — view layer only.
 *
 * The 28-space ring is topologically fixed (8 tiles per edge, corners at
 * ring indices 0/7/14/21) but the rendered rectangle stretches to whatever
 * aspect the screen provides: tile rects are fractions of the container,
 * so a wide desktop board gets wide tiles and a phone gets a compact
 * square. The engine never sees these coordinates.
 */

export const GRID = 8;
export const RING_SIZE = 28;

export interface TileRect {
	index: number;
	col: number;
	row: number;
	x: number;
	y: number;
	w: number;
	h: number;
}

/**
 * Map ring index → tile rect.
 * 0–7  bottom edge, right→left (Earth corner → Wormhole Alpha)
 * 8–13 left edge,  bottom→top  (→ Black Hole corner)
 * 14–21 top edge,  left→right  (→ Wormhole Beta corner)
 * 22–26 right edge, top→bottom (→ back to Earth)
 */
export function tileRects(width: number, height: number): TileRect[] {
	const cw = width / GRID;
	const ch = height / GRID;
	const rects: TileRect[] = [];
	for (let i = 0; i < RING_SIZE; i += 1) {
		let col: number;
		let row: number;
		if (i <= 7) {
			col = 7 - i;
			row = 7;
		} else if (i <= 13) {
			col = 0;
			row = 14 - i;
		} else if (i <= 21) {
			col = i - 14;
			row = 0;
		} else {
			col = 7;
			row = i - 21;
		}
		rects.push({ index: i, col, row, x: col * cw, y: row * ch, w: cw, h: ch });
	}
	return rects;
}

/** The reserved center void (6×6 logical cells) where the Command Deck sits. */
export function centerVoid(
	width: number,
	height: number,
): { x: number; y: number; w: number; h: number } {
	return { x: width / GRID, y: height / GRID, w: (width * 6) / GRID, h: (height * 6) / GRID };
}

/** 2×2 docking-bay quadrant for a player slot (no overlap, all four fit). */
export function tokenQuadrant(slot: number): { cx: number; cy: number } {
	switch (((slot % 4) + 4) % 4) {
		case 0:
			return { cx: 0, cy: 1 };
		case 1:
			return { cx: 1, cy: 1 };
		case 2:
			return { cx: 0, cy: 0 };
		default:
			return { cx: 1, cy: 0 };
	}
}

/** Center point (px) of a player's docking quadrant inside a tile rect. */
export function tokenCenter(rect: TileRect, slot: number): { x: number; y: number } {
	const q = tokenQuadrant(slot);
	return {
		x: rect.x + ((q.cx + 0.5) * rect.w) / 2,
		y: rect.y + ((q.cy + 0.5) * rect.h) / 2,
	};
}

/** Token diameter (px) scaled to the tile, clamped for legibility. */
export function tokenSize(rect: TileRect): number {
	return Math.max(12, Math.min(30, Math.min(rect.w, rect.h) * 0.4));
}
