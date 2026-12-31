import { BOARD } from "$lib/engine/board";

export interface Cell {
	row: number;
	column: number;
}

export interface Rect {
	left: number;
	top: number;
	width: number;
	height: number;
}

export const desktopCells: readonly Cell[] = BOARD.map((space) => {
	if (space.position <= 7) return { row: 8, column: 8 - space.position };
	if (space.position <= 14) return { row: 15 - space.position, column: 1 };
	if (space.position <= 21) return { row: 1, column: space.position - 13 };
	return { row: space.position - 20, column: 8 };
});

/** Four-column perimeter used by the phone layout; every consecutive ring
 * step is adjacent, including 27 → 0. */
export const compactCells: readonly Cell[] = BOARD.map((space) => {
	const position = space.position;
	if (position <= 3) return { row: 12, column: 4 - position };
	if (position <= 13) return { row: 15 - position, column: 1 };
	if (position <= 17) return { row: 1, column: position - 13 };
	return { row: position - 16, column: 4 };
});

export const visualSpaces = [...BOARD].sort((a, b) => {
	const aCell = desktopCells[a.position] ?? { row: 0, column: 0 };
	const bCell = desktopCells[b.position] ?? { row: 0, column: 0 };
	return aCell.row - bCell.row || aCell.column - bCell.column;
});

/** Coordinates are relative to the board, so scrolling both rectangles by the
 * same delta leaves the flying token attached to its dock. */
export function getFlightStyle(board: Rect, dock: Rect): string {
	const size = Math.max(28, Math.min(48, dock.width * 0.42));
	const left = dock.left - board.left + dock.width / 2 - size / 2;
	const top = dock.top - board.top + dock.height / 2 - size / 2;
	return `left:${left}px;top:${top}px;width:${size}px;height:${size}px;`;
}
