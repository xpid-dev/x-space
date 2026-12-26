/**
 * Rendered grid geometry for the perimeter board (view layer).
 *
 * Reference topology: an 8×8 perimeter — 28 ring tiles (1-thick ring) with a
 * 6×6 center void. Layout is clockwise from Earth:
 *
 *     (0,0) TL: Black Hole      (0,1..6) top edge: 15–20      (0,7) TR: Wormhole Beta
 *     (1,0)    left edge: 13–8   center void (6×6): HUD under the grid       (1,7) right edge: 22
 *     …                                                                                   …
 *     (6,0)    left edge: 8       center void                                  (6,7) right edge: 27
 *     (7,0) BL: Wormhole Alpha   (7,1..6) bottom edge: 6–1      (7,7) BR: Earth
 *
 * The board is not required to be square or 8×8 at render time — cells use
 * fractional 1fr tracks, so this map (and the tokens) adapt to any viewport.
 * 8 is only the reference ring size: 28 spaces = 4 edges × 6 tiles + 4 corners.
 */
export const GRID = 8;

export interface Cell {
	row: number;
	col: number;
}

/** Explicit, pinned index → (row, col) mapping — corners asserted by geometry.test.ts. */
export function spaceCell(index: number): Cell {
	if (index < 0 || index > 27) throw new RangeError(`unknown space index ${index}`);
	if (index === 0) return { row: 7, col: 7 }; // Earth — bottom-right
	if (index === 7) return { row: 7, col: 0 }; // Wormhole Alpha — bottom-left
	if (index === 14) return { row: 0, col: 0 }; // Black Hole — top-left
	if (index === 21) return { row: 0, col: 7 }; // Wormhole Beta — top-right
	if (index >= 1 && index <= 6) return { row: 7, col: 7 - index }; // bottom edge: 1→(7,6)…6→(7,1)
	if (index >= 8 && index <= 13) return { row: 14 - index, col: 0 }; // left edge: 8→(6,0)…13→(1,0)
	if (index >= 15 && index <= 20) return { row: 0, col: index - 14 }; // top edge: 15→(0,1)…20→(0,6)
	return { row: index - 21, col: 7 }; // right edge: 22→(1,7)…27→(6,7)
}

/** Fractional center of a cell, as percentages of the board container. */
export function cellCenter(cell: Cell): { x: number; y: number } {
	return { x: ((cell.col + 0.5) / GRID) * 100, y: ((cell.row + 0.5) / GRID) * 100 };
}

/** Fractional center of a space index, as percentages of the board container. */
export function spaceCenter(index: number): { x: number; y: number } {
	return cellCenter(spaceCell(index));
}

/** 2×2 sub-grid position of a 0–3 player index (P1→TL, P2→TR, P3→BL, P4→BR). */
export function tokenCell(playerIndex: number): { row: number; col: number } {
	if (playerIndex < 0 || playerIndex > 3) throw new RangeError(`unknown player ${playerIndex}`);
	return { row: playerIndex >= 2 ? 1 : 0, col: playerIndex % 2 };
}

/** Player hues — neon accent per color group, reads well on obsidian. */
export const PLAYER_COLORS = ["#22d3ee", "#fbbf24", "#34d399", "#f472b6"] as const;
