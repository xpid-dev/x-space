// View-layer geometry: maps a ring index to a cell in an 8x8 perimeter grid.
// The corners force an 8x8 topology (0 bottom-right, 7 bottom-left, 14 top-left,
// 21 top-right); the grid itself stretches to the viewport aspect via CSS, so
// cells are square on phones and wide on landscape desktops. The 6x6 interior
// (rows/cols 1..6) is reserved for the Command Deck.
export interface GridCell {
	row: number; // 0-based, top to bottom
	col: number; // 0-based, left to right
}

export const GRID_SIZE = 8;

export function ringToGrid(index: number): GridCell {
	if (index >= 0 && index <= 7) return { row: 7, col: 7 - index }; // bottom: right -> left
	if (index >= 8 && index <= 13) return { row: 14 - index, col: 0 }; // left: bottom -> top
	if (index >= 14 && index <= 21) return { row: 0, col: index - 14 }; // top: left -> right
	if (index >= 22 && index <= 27) return { row: index - 21, col: 7 }; // right: top -> bottom
	throw new RangeError(`Ring index out of range: ${index}`);
}
