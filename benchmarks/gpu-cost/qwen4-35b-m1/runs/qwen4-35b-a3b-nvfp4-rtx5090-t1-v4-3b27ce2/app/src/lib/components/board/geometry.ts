/**
 * Board geometry helpers (view layer only — the engine stays geometry-agnostic).
 *
 * Reference topology: an 8×8 grid whose 28 perimeter cells carry the ring.
 * Corners follow docs/1-overview.md §2: Earth 00 bottom-right, Wormhole Alpha
 * 07 bottom-left, Black Hole 14 top-left, Wormhole Beta 21 top-right. Cells
 * stretch to fill whatever aspect ratio the viewport offers, so the rendered
 * perimeter is wider-than-tall on landscape desktop and reflows on phones.
 */
import { BOARD_SIZE } from "$lib/engine/board";

export const GRID_SIZE = 8;

export interface CellPos {
	row: number;
	col: number;
}

/** Grid cell for a ring index (wraps defensively). */
export function cellFor(index: number): CellPos {
	const i = ((index % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
	// Bottom row: 0 (bottom-right) → 7 (bottom-left), right to left.
	if (i <= 7) return { row: 7, col: 7 - i };
	// Left column: 7 → 14 (top-left), bottom to top.
	if (i <= 14) return { row: 7 - (i - 7), col: 0 };
	// Top row: 14 → 21 (top-right), left to right.
	if (i <= 21) return { row: 0, col: i - 14 };
	// Right column: 21 → 27, top to bottom (28 ≡ 0 closes the ring at Earth).
	return { row: i - 21, col: 7 };
}

/** Tile center as a percentage of the board box (for absolutely-positioned FX). */
export function cellCenterPercent(index: number): { x: number; y: number } {
	const { row, col } = cellFor(index);
	return {
		x: ((col + 0.5) / GRID_SIZE) * 100,
		y: ((row + 0.5) / GRID_SIZE) * 100,
	};
}

export function isCorner(index: number): boolean {
	return index === 0 || index === 7 || index === 14 || index === 21;
}

export type BoardSide = "bottom" | "left" | "top" | "right";

export function sideFor(index: number): BoardSide {
	const { row, col } = cellFor(index);
	if (row === 7) return "bottom";
	if (row === 0) return "top";
	if (col === 0) return "left";
	return "right";
}
