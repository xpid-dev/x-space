/**
 * Ring → grid mapping for the adaptive board.
 *
 * The cell topology is always 8 columns × 8 rows so every side holds
 * exactly 7 ring steps and the canonical corners stay at ring indices
 * 0 (bottom-right), 7 (bottom-left), 14 (top-left), 21 (top-right).
 * Adaptivity comes from the board container filling the viewport: the
 * 8×8 grid stretches (CSS `1fr` tracks), so tiles are wide rectangles
 * on landscape screens and tall rectangles on phones — never a fixed
 * square with dead margins. The interior 6×6 cells are the HUD void.
 */

export const GRID_COLS = 8;
export const GRID_ROWS = 8;

export interface GridCell {
	/** 0-based grid column (left → right). */
	col: number;
	/** 0-based grid row (top → bottom). */
	row: number;
}

export function gridCellForIndex(index: number): GridCell {
	if (!Number.isInteger(index) || index < 0 || index >= 28) {
		throw new RangeError(`ring index out of range: ${index}`);
	}
	// Bottom edge, right → left: 0..7
	if (index <= 7) return { col: 7 - index, row: 7 };
	// Left edge, bottom → top: 8..14
	if (index <= 14) return { col: 0, row: 14 - index };
	// Top edge, left → right: 15..21
	if (index <= 21) return { col: index - 14, row: 0 };
	// Right edge, top → bottom: 22..27
	return { col: 7, row: index - 21 };
}

export function isPerimeterCell(cell: GridCell): boolean {
	return (
		cell.col === 0 || cell.row === 0 || cell.col === GRID_COLS - 1 || cell.row === GRID_ROWS - 1
	);
}

/** CSS grid *lines* (1-based) bounding the interior HUD void: cells rows/cols 1..6. */
export const HUD_VOID = { startRow: 2, startCol: 2, endRow: 8, endCol: 8 } as const;
