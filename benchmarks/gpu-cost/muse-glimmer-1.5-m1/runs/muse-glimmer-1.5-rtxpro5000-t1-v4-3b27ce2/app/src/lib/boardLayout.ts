/**
 * View-only ring → 8×8 grid mapping (clockwise from bottom-right Earth).
 * Row 0 is the top row; the center void is rows 2–5 × cols 2–5.
 */
export interface GridCell {
	row: number;
	col: number;
}

export function ringToGrid(index: number): GridCell {
	if (index >= 0 && index <= 6) return { row: 7, col: 7 - index };
	if (index === 7) return { row: 7, col: 0 };
	if (index >= 8 && index <= 13) return { row: 14 - index, col: 0 };
	if (index === 14) return { row: 0, col: 0 };
	if (index >= 15 && index <= 20) return { row: 0, col: index - 14 };
	if (index === 21) return { row: 0, col: 7 };
	return { row: index - 21, col: 7 };
}

/** Slot offset (in % of a cell) for the 2×2 token dock. */
export function dockSlot(slot: number): { x: number; y: number } {
	switch (slot % 4) {
		// Centers stay a full half-token inside the cell so tokens never spill.
		case 0:
			return { x: 25, y: 36 };
		case 1:
			return { x: 75, y: 36 };
		case 2:
			return { x: 25, y: 72 };
		default:
			return { x: 75, y: 72 };
	}
}
