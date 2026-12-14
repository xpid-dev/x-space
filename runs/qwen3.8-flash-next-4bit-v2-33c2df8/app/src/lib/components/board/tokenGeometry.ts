/**
 * Pure token-slot geometry for the board view (no DOM, no Svelte — trivially testable).
 *
 * Conventions identical to `board.ts`: the 28 spaces are single perimeter cells
 * of the 8×8 grid, addressed by (row, col) with `row` counted **from the top**
 * (0 = top edge) and `col` from the left.
 */

import { boardAt } from "$lib/engine/board";
import type { Space } from "$lib/engine/types";

/**
 * Board-percentage centre (x from the left, y from the bottom — both 0–100 of
 * the board box) of one of the four token sub-slots inside a tile's 2×2
 * token subgrid.
 *
 * `slot = playerIndex`: slots 0/2 take the inward column half, slots 0/1 the
 * inward row half — so any tile can host up to four ships without overlap or
 * clipping, including Earth at the start line where everyone begins docked.
 */
export function slotCenter(space: Space, slot: number): { x: number; y: number } {
	const inCol = slot % 2; // 0 = inward column half, 1 = outward column half
	const inRow = Math.floor(slot / 2) & 1; // 0 = inward row half, 1 = outward row half
	let x: number;
	if (space.col === 7) {
		x = inCol === 0 ? 90.625 : 96.875;
	} else if (space.col === 0) {
		x = inCol === 0 ? 9.375 : 3.125;
	} else {
		x = (space.col + (inCol === 0 ? 0.32 : 0.68)) * 12.5;
	}
	let y: number;
	if (space.row === 7) {
		y = inRow === 0 ? 9.375 : 3.125; // bottom edge — inward (toward the void) is up
	} else if (space.row === 0) {
		y = inRow === 0 ? 90.625 : 96.875; // top edge — inward is down
	} else {
		y = (7 - space.row + (inRow === 0 ? 0.32 : 0.68)) * 12.5;
	}
	return { x, y };
}

/**
 * The fly path for a travelled path: the centre of every space the ship
 * passes (and, for a warp, the jump target) in travel order — consecutive
 * entries are ring-adjacent cells, except warp chords, which cut straight
 * across the central void.
 */
export function flyPath(waypoints: readonly number[], slot: number): { x: number; y: number }[] {
	return waypoints.map((index) => slotCenter(boardAt(index), slot));
}

/* --------------------------------- warp chords -------------------------------- */

/** Shortest ring distance between two space indexes (0–14). */
function ringDistance(a: number, b: number): number {
	const cw = (((b - a) % 28) + 28) % 28;
	const ccw = (((a - b) % 28) + 28) % 28;
	return Math.min(cw, ccw);
}

/**
 * True when a hop leaps more than four cells around the ring — a warp chord
 * (e.g. the Wormhole pair 7 ↔ 21, 14 cells across the void) rather than a
 * tile-by-tile step. Drives the Enhanced-Visuals warp sweep and the warp whoosh.
 */
export function isChordHop(from: number, to: number): boolean {
	return ringDistance(from, to) > 4;
}

/**
 * The first chord hop in a travelled path (consecutive space-index pairs,
 * optionally starting from the ship's pre-move space). `null` = ordinary travel.
 */
export function chordLeg(
	path: readonly number[],
	startSpace: number | null = null,
): readonly [number, number] | null {
	let prev = startSpace;
	for (const space of path) {
		if (prev !== null && isChordHop(prev, space)) return [prev, space];
		prev = space;
	}
	return null;
}

/* ------------------------------ inspector anchor ------------------------------ */

/** Top-left corner (board %, y from the top) + size of a floating inspector card. */
export interface InspectorBox {
	/** Left edge, board % (0–100). */
	readonly x: number;
	/** Top edge, board % (0–100). */
	readonly y: number;
}

/** Inspector footprint as a fraction of the board box (42.5 % × 44 %). */
export const INSPECTOR_W = 42.5;
export const INSPECTOR_H = 44;

const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));

/**
 * Where to float the Property Inspector for a tile: on the INNER side of the
 * board edge that owns the tile (so it never covers the tile it describes,
 * the command module, or another ring tile), and sliding along that edge
 * until it fits inside the board box. Pure % geometry, like `slotCenter` —
 * `x + width ≤ 100` and `y + height ≤ 100` hold for every one of the 28
 * spaces at every viewport, which is what keeps 768×1024 free of clipping.
 */
export function inspectorBox(space: Space): InspectorBox {
	const bottom = space.row === 7;
	const top = space.row === 0;
	const left = space.col === 0;
	const right = space.col === 7;
	if (bottom || top) {
		// slides along the horizontal edge, one cell-width clear of the ring
		const cx = space.col === 0 ? 4 : space.col === 7 ? 96 : (space.col + 0.5) * 12.5;
		const x = clamp(cx - INSPECTOR_W / 2, 12.5 + 1, 87.5 - INSPECTOR_W - 1);
		const y = bottom ? 100 - INSPECTOR_H - 12.5 - 0.5 : 12.5 + 1;
		return { x, y };
	}
	if (left) {
		const cy = space.row === 0 ? 4 : space.row === 7 ? 96 : (7 - space.row + 0.5) * 12.5;
		const y = clamp(cy - INSPECTOR_H / 2, 12.5 + 1, 87.5 - INSPECTOR_H - 1);
		return { x: 12.5 + 1, y: Math.max(1, y) };
	}
	if (right) {
		const cy = space.row === 0 ? 4 : space.row === 7 ? 96 : (7 - space.row + 0.5) * 12.5;
		const y = clamp(cy - INSPECTOR_H / 2, 12.5 + 1, 87.5 - INSPECTOR_H - 1);
		return { x: 87.5 - INSPECTOR_W - 1, y: Math.max(1, y) };
	}
	throw new RangeError(`inspectorBox: space ${space.index} is not a perimeter tile`);
}
