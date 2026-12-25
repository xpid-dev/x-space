import { describe, expect, it } from "vitest";
import { BOARD_SIZE, getSpace } from "$lib/engine/board";
import { gridCellForSpace } from "./layout";

describe("board grid layout", () => {
	it("places the four corners at the documented reference positions", () => {
		expect(gridCellForSpace(0)).toEqual({ row: 8, col: 8 });
		expect(gridCellForSpace(7)).toEqual({ row: 8, col: 1 });
		expect(gridCellForSpace(14)).toEqual({ row: 1, col: 1 });
		expect(gridCellForSpace(21)).toEqual({ row: 1, col: 8 });
		expect(getSpace(0).name).toBe("Earth");
		expect(getSpace(7).name).toBe("Wormhole Alpha");
		expect(getSpace(14).name).toBe("Black Hole");
		expect(getSpace(21).name).toBe("Wormhole Beta");
	});

	it("advances clockwise around the perimeter from Earth", () => {
		expect(gridCellForSpace(1)).toEqual({ row: 8, col: 7 });
		expect(gridCellForSpace(8)).toEqual({ row: 7, col: 1 });
		expect(gridCellForSpace(13)).toEqual({ row: 2, col: 1 });
		expect(gridCellForSpace(15)).toEqual({ row: 1, col: 2 });
		expect(gridCellForSpace(20)).toEqual({ row: 1, col: 7 });
		expect(gridCellForSpace(22)).toEqual({ row: 2, col: 8 });
		expect(gridCellForSpace(27)).toEqual({ row: 7, col: 8 });
	});

	it("uses 28 unique perimeter cells and leaves the center 6×6 free", () => {
		const cells = Array.from({ length: BOARD_SIZE }, (_, index) => gridCellForSpace(index));
		expect(new Set(cells.map((cell) => `${cell.row}:${cell.col}`)).size).toBe(28);
		for (const cell of cells) {
			const onPerimeter = cell.row === 1 || cell.row === 8 || cell.col === 1 || cell.col === 8;
			expect(onPerimeter).toBe(true);
		}
	});

	it("rejects invalid indices", () => {
		expect(() => gridCellForSpace(-1)).toThrow(RangeError);
		expect(() => gridCellForSpace(28)).toThrow(RangeError);
		expect(() => gridCellForSpace(2.5)).toThrow(RangeError);
	});
});
