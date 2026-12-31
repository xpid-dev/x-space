/**
 * View-layer grid mapping for the 28-space ring (NOT engine geometry —
 * the engine stays layout-agnostic).
 *
 * The ring is topologically 8×8: corners at 0/7/14/21, six tiles per side.
 * Cells stretch to fill whatever rectangle the screen offers, so the
 * rendered board adapts its aspect ratio (docs/1-overview.md §2).
 *
 * Ring walk: 0 (bottom-right) → left along the bottom → 7 (bottom-left) →
 * up the left side → 14 (top-left) → right along the top → 21 (top-right) →
 * down the right side → back to 0.
 */
export const GRID = 8;

export interface CellPos {
	row: number;
	col: number;
}

export function tileCell(index: number): CellPos {
	if (index <= 0) return { row: 7, col: 7 };
	if (index < 7) return { row: 7, col: 7 - index };
	if (index < 14) return { row: 14 - index, col: 0 };
	if (index < 21) return { row: 0, col: index - 14 };
	if (index === 21) return { row: 0, col: 7 };
	return { row: index - 21, col: 7 };
}

/** Two-digit orbital index readout ("00"–"27"). */
export function orbitalLabel(index: number): string {
	return String(index).padStart(2, "0");
}
