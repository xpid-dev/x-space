import { describe, expect, it } from "vitest";
import { compactCells, desktopCells, getFlightStyle, visualSpaces } from "./layout";

describe("adaptive board layout", () => {
	it("keeps canonical corners on the desktop perimeter", () => {
		expect(desktopCells[0]).toEqual({ row: 8, column: 8 });
		expect(desktopCells[7]).toEqual({ row: 8, column: 1 });
		expect(desktopCells[14]).toEqual({ row: 1, column: 1 });
		expect(desktopCells[21]).toEqual({ row: 1, column: 8 });
	});

	it("keeps every compact hop adjacent instead of becoming a row-major grid", () => {
		expect(new Set(compactCells.map((cell) => `${cell.row}:${cell.column}`)).size).toBe(28);
		for (let position = 0; position < 28; position += 1) {
			const current = compactCells[position];
			const next = compactCells[(position + 1) % 28];
			if (!current || !next) throw new Error("Missing compact cell");
			expect(Math.abs(current.row - next.row) + Math.abs(current.column - next.column)).toBe(1);
		}
		const firstRow = visualSpaces
			.filter((space) => compactCells[space.position]?.row === 1)
			.map((space) => space.position);
		expect(firstRow).toEqual([14, 15, 16, 17]);
	});

	it("keeps flight coordinates stable when the board scrolls", () => {
		const board = { left: 10, top: 20, width: 390, height: 844 };
		const dock = { left: 100, top: 500, width: 90, height: 40 };
		const style = getFlightStyle(board, dock);
		const scrolled = getFlightStyle(
			{ ...board, top: board.top - 175 },
			{ ...dock, top: dock.top - 175 },
		);
		expect(scrolled).toBe(style);
	});
});
