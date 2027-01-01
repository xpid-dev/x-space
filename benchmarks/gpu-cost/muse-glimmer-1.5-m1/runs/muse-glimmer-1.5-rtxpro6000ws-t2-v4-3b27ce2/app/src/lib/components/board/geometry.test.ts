import { describe, expect, it } from "vitest";
import { boardDimensions, ringCell } from "./geometry";

describe("ringCell", () => {
	it.each([
		[10, 6],
		[8, 8],
		[6, 10],
	])("places all 28 cells uniquely in %ix%i", (cols, rows) => {
		const cells = Array.from({ length: 28 }, (_, i) => ringCell(i, cols, rows));
		expect(new Set(cells.map((c) => `${c.column},${c.row}`)).size).toBe(28);
		for (const cell of cells) {
			expect(cell.column).toBeGreaterThanOrEqual(1);
			expect(cell.column).toBeLessThanOrEqual(cols);
			expect(cell.row).toBeGreaterThanOrEqual(1);
			expect(cell.row).toBeLessThanOrEqual(rows);
			const onEdge =
				cell.column === 1 || cell.column === cols || cell.row === 1 || cell.row === rows;
			expect(onEdge).toBe(true);
		}
	});

	it("keeps corners on geometric corners for 8x8", () => {
		expect(ringCell(0, 8, 8)).toEqual({ column: 8, row: 8 });
		expect(ringCell(7, 8, 8)).toEqual({ column: 1, row: 8 });
		expect(ringCell(14, 8, 8)).toEqual({ column: 1, row: 1 });
		expect(ringCell(21, 8, 8)).toEqual({ column: 8, row: 1 });
	});

	it("picks adaptive dimensions by aspect", () => {
		expect(boardDimensions(1.6)).toEqual({ cols: 10, rows: 6 });
		expect(boardDimensions(1)).toEqual({ cols: 8, rows: 8 });
		expect(boardDimensions(0.46)).toEqual({ cols: 6, rows: 10 });
	});
});
