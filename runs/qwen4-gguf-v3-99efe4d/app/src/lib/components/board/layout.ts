/**
 * View-layer geometry: maps ring indices (0–27) onto the reference 8×8 grid.
 *
 * The engine is geometry-agnostic; this mapping is the single place where the
 * rendered topology is decided. Reference placement (docs/1-overview.md §2):
 * Earth bottom-right (0), Wormhole Alpha bottom-left (7), Black Hole top-left
 * (14), Wormhole Beta top-right (21); movement runs 0 → 7 along the bottom,
 * up the left side, 14 → 21 across the top, and down the right side home.
 *
 * Token slot positions are NOT constants here: Board.svelte derives them from
 * the live .tile-slots rects so tokens always sit exactly on the sub-grid.
 */

export type RingSide = "bottom" | "left" | "top" | "right";

export interface RingCell {
	readonly row: number;
	readonly col: number;
	readonly side: RingSide;
}

/** Ring index → 8×8 cell. Pure; no DOM access. */
export function ringToCell(index: number): RingCell {
	if (index === 0) return { row: 7, col: 7, side: "bottom" };
	if (index < 7) return { row: 7, col: 7 - index, side: "bottom" };
	if (index === 7) return { row: 7, col: 0, side: "left" };
	if (index < 14) return { row: 7 - (index - 7), col: 0, side: "left" };
	if (index === 14) return { row: 0, col: 0, side: "top" };
	if (index < 21) return { row: 0, col: index - 14, side: "top" };
	if (index === 21) return { row: 0, col: 7, side: "right" };
	return { row: index - 21, col: 7, side: "right" };
}
