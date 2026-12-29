import { BOARD_SIZE } from "$lib/engine/board";

export type BoardMode = "perimeter" | "reflow";

export interface Coordinate {
	row: number;
	column: number;
}

export interface RingLayout {
	mode: BoardMode;
	columns: number;
	rows: number;
	coordinates: readonly Coordinate[];
}

function perimeterCoordinates(): Coordinate[] {
	return Array.from({ length: BOARD_SIZE }, (_, index) => {
		if (index === 0) return { row: 8, column: 8 };
		if (index <= 7) return { row: 8, column: 8 - index };
		if (index <= 14) return { row: 8 - (index - 7), column: 1 };
		if (index <= 21) return { row: 1, column: index - 13 };
		return { row: index - 20, column: 8 };
	});
}

function reflowCoordinates(): Coordinate[] {
	return Array.from({ length: BOARD_SIZE }, (_, index) => {
		const row = Math.floor(index / 4);
		const offset = index % 4;
		return { row: row + 1, column: (row % 2 === 0 ? offset : 3 - offset) + 1 };
	});
}

export function getRingLayout(mode: BoardMode): RingLayout {
	if (mode === "reflow") {
		return { mode, columns: 4, rows: 7, coordinates: reflowCoordinates() };
	}
	return { mode, columns: 8, rows: 8, coordinates: perimeterCoordinates() };
}

export function getBoardMode(width: number): BoardMode {
	return width < 640 ? "reflow" : "perimeter";
}
