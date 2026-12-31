import { BOARD_SIZE } from "$lib/engine/board";

export interface TileLayout {
	readonly row: number;
	readonly column: number;
	readonly mobileRow: number;
	readonly mobileColumn: number;
}

// A Hamiltonian cycle keeps every consecutive ring index adjacent on phones,
// including the 27 → 0 return edge. Coordinates are zero-based grid cells.
const MOBILE_PATH = [
	[0, 0],
	[1, 0],
	[2, 0],
	[3, 0],
	[4, 0],
	[5, 0],
	[6, 0],
	[6, 1],
	[5, 1],
	[4, 1],
	[3, 1],
	[2, 1],
	[1, 1],
	[1, 2],
	[2, 2],
	[3, 2],
	[4, 2],
	[5, 2],
	[6, 2],
	[6, 3],
	[5, 3],
	[4, 3],
	[3, 3],
	[2, 3],
	[1, 3],
	[0, 3],
	[0, 2],
	[0, 1],
] as const;

export function getTileLayout(index: number): TileLayout {
	if (!Number.isInteger(index) || index < 0 || index >= BOARD_SIZE) {
		throw new RangeError(`No tile layout for board index ${index}.`);
	}
	let row: number;
	let column: number;
	if (index <= 7) {
		row = 8;
		column = 8 - index;
	} else if (index <= 14) {
		row = 15 - index;
		column = 1;
	} else if (index <= 21) {
		row = 1;
		column = index - 13;
	} else {
		row = index - 20;
		column = 8;
	}
	const mobilePosition = MOBILE_PATH[index];
	if (!mobilePosition) throw new RangeError(`No mobile layout for board index ${index}.`);
	return {
		row,
		column,
		mobileRow: mobilePosition[0] + 2,
		mobileColumn: mobilePosition[1] + 1,
	};
}
