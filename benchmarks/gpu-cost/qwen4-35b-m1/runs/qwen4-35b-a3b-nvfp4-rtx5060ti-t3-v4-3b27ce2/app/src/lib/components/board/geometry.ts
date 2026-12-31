/**
 * View-layer board geometry: maps the invariant 28-space ring onto an 8×8
 * grid perimeter.
 *
 * Ring topology is an invariant — indices 0/7/14/21 always land on the
 * geometric corners (Earth bottom-right, Wormhole Alpha bottom-left, Black
 * Hole top-left, Wormhole Beta top-right). Adaptability comes from cell
 * aspect and filled board area, never from shifting corner indices.
 *
 * This module is the single source of truth for tile placement and token
 * slot math; the token overlay derives from it (percentages of the board
 * box — resize-proof without observers).
 */

import { BLACKHOLE_INDEX, WORMHOLE_ALPHA_INDEX, WORMHOLE_BETA_INDEX } from "$lib/engine/board";

export const GRID_SIZE = 8;

export interface CellPos {
	readonly row: number;
	readonly col: number;
}

export type BoardEdge = "bottom" | "left" | "top" | "right";

function buildRing(): CellPos[] {
	const cells: CellPos[] = [];
	// Bottom edge (row 7), right → left: spaces 0–7 (Earth at bottom-right).
	for (let col = GRID_SIZE - 1; col >= 0; col -= 1) {
		cells.push({ row: GRID_SIZE - 1, col });
	}
	// Left edge (col 0), bottom → top: spaces 8–14.
	for (let row = GRID_SIZE - 2; row >= 0; row -= 1) {
		cells.push({ row, col: 0 });
	}
	// Top edge (row 0), left → right: spaces 15–21.
	for (let col = 1; col <= GRID_SIZE - 1; col += 1) {
		cells.push({ row: 0, col });
	}
	// Right edge (col 7), top → bottom: spaces 22–27.
	for (let row = 1; row <= GRID_SIZE - 2; row += 1) {
		cells.push({ row, col: GRID_SIZE - 1 });
	}
	return cells;
}

/** Ring cell (row, col) per space index, on the 8×8 perimeter. */
export const RING_CELLS: readonly CellPos[] = buildRing();

export function getRingCell(space: number): CellPos {
	const cell = RING_CELLS[space];
	if (!cell) {
		throw new Error(`Ring cell missing for space ${space}`);
	}
	return cell;
}

export function edgeOf(space: number): BoardEdge {
	if (space <= WORMHOLE_ALPHA_INDEX) return "bottom";
	if (space <= BLACKHOLE_INDEX) return "left";
	if (space <= WORMHOLE_BETA_INDEX) return "top";
	return "right";
}

/** One grid cell as a fraction of the board box (gapless perimeter tiling). */
export const CELL_FRACTION = 1 / GRID_SIZE;

/**
 * Tile docking bay: the bottom 40% of every tile hosts the 2×2 ship grid,
 * keeping sector names/readouts legible above the fleet.
 */
export const DOCK_TOP_FRACTION = 0.6;
const DOCK_ROW_HEIGHT = (1 - DOCK_TOP_FRACTION) / 2;

export interface SlotPoint {
	/** Fraction of board width (0–1), token center. */
	readonly x: number;
	/** Fraction of board height (0–1), token center. */
	readonly y: number;
}

/**
 * Center of a 2×2 docking-bay quadrant inside a tile, as board fractions.
 * Slot = player seat index (0–3), stable so co-located ships never overlap.
 * Dock band spans row+0.6 … row+1.0; quadrant rows are DOCK_ROW_HEIGHT tall,
 * so row centers sit at +0.7 and +0.9.
 */
export function tokenSlotCenter(space: number, slot: number): SlotPoint {
	const cell = getRingCell(space);
	const quadrant = ((slot % 4) + 4) % 4;
	const qx = quadrant % 2;
	const qy = Math.floor(quadrant / 2);
	return {
		x: (cell.col + 0.25 + qx * 0.5) * CELL_FRACTION,
		y: (cell.row + DOCK_TOP_FRACTION + DOCK_ROW_HEIGHT * (qy + 0.5)) * CELL_FRACTION,
	};
}

export function toPercent(fraction: number): string {
	return `${(fraction * 100).toFixed(3)}%`;
}

/** Subtle banking angle (deg) for a hop between two ring spaces. */
export function hopBank(from: number, to: number): number {
	const a = getRingCell(from);
	const b = getRingCell(to);
	const dCol = b.col - a.col;
	const dRow = b.row - a.row;
	if (dCol > 0) return 8;
	if (dCol < 0) return -8;
	if (dRow > 0) return 6;
	return -6;
}
