/**
 * View-layer board geometry (pure math, no DOM).
 *
 * The 28-space ring maps onto an 8×8 perimeter grid: corners at 0/7/14/21 with
 * six middle tiles per side is a ring-order invariant, so the grid topology is
 * fixed — the *rendered* geometry adapts instead. The board container stretches
 * to any viewport aspect ratio (wide on landscape desktop, tall on phones), so
 * tiles adapt their aspect; all pixel positions derive from measured metrics.
 */

export interface BoardMetrics {
	width: number;
	height: number;
	cellW: number;
	cellH: number;
}

export interface CellPos {
	row: number;
	col: number;
}

/** Docking-bay sub-grid fractions of a tile (shared by Tile render + token overlay). */
export const DOCK = { top: 0.6, height: 0.33, insetX: 0.07 } as const;

const RING = 28;

/** Clockwise ring index → 8×8 grid cell. 0 bottom-right, 7 bottom-left, 14 top-left, 21 top-right. */
export function ringCell(index: number): CellPos {
	const p = ((index % RING) + RING) % RING;
	if (p <= 7) return { row: 7, col: 7 - p };
	if (p <= 13) return { row: 14 - p, col: 0 };
	if (p <= 21) return { row: 0, col: p - 14 };
	return { row: p - 21, col: 7 };
}

export function tileRect(
	index: number,
	m: BoardMetrics,
): { x: number; y: number; w: number; h: number } {
	const { row, col } = ringCell(index);
	return { x: col * m.cellW, y: row * m.cellH, w: m.cellW, h: m.cellH };
}

export function tileCenter(index: number, m: BoardMetrics): { cx: number; cy: number } {
	const r = tileRect(index, m);
	return { cx: r.x + r.w / 2, cy: r.y + r.h / 2 };
}

/** Center of one 2×2 docking-bay cell (dr/dc ∈ {0,1}) of a tile, in board pixels. */
export function dockCellCenter(
	index: number,
	dr: number,
	dc: number,
	m: BoardMetrics,
): { cx: number; cy: number } {
	const r = tileRect(index, m);
	const dockW = r.w * (1 - 2 * DOCK.insetX);
	const dockH = r.h * DOCK.height;
	const dockX = r.x + r.w * DOCK.insetX;
	const dockY = r.y + r.h * DOCK.top;
	return {
		cx: dockX + (dc + 0.5) * (dockW / 2),
		cy: dockY + (dr + 0.5) * (dockH / 2),
	};
}

/** Token size fitting a dock cell, clamped for legibility. */
export function tokenSize(m: BoardMetrics): number {
	const dockW = (m.cellW * (1 - 2 * DOCK.insetX)) / 2;
	const dockH = (m.cellH * DOCK.height) / 2;
	return Math.max(12, Math.min(40, Math.min(dockW, dockH) * 0.92));
}

/**
 * Banking roll (deg) for a hop arriving at `tile`, derived from the edge the
 * ship travels along: leftward hops bank one way, rightward the other.
 */
export function ringBankDeg(tile: number): number {
	const from = (((tile - 1) % RING) + RING) % RING;
	if (from <= 6) return -7; // bottom edge, traveling left
	if (from >= 14 && from <= 20) return 7; // top edge, traveling right
	return 0; // vertical edges: Z-lift carries the beat instead
}

/** Two-digit orbital index, e.g. 3 → "03". */
export function pad2(n: number): string {
	return n.toString().padStart(2, "0");
}
