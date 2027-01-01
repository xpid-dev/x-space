import { describe, expect, it } from "vitest";
import { layoutForAspect, perimeterLayout } from "./geometry";

describe("perimeterLayout", () => {
	it.each([
		[10, 6],
		[8, 8],
		[6, 10],
	])("%dx%d covers all 28 ring indices exactly once", (cols, rows) => {
		const layout = perimeterLayout(cols, rows);
		expect(layout.cells).toHaveLength(28);
		const seen = new Set(layout.cells.map((c) => `${c.col},${c.row}`));
		expect(seen.size).toBe(28);
		expect(
			layout.cells.every((c) => c.col >= 0 && c.col < cols && c.row >= 0 && c.row < rows),
		).toBe(true);
		// corners at segment boundaries (7/14/21 only when cols === rows === 8)
		expect(layout.cells[0]).toEqual({ col: cols - 1, row: rows - 1 });
		expect(layout.cells[cols - 1]).toEqual({ col: 0, row: rows - 1 });
		expect(layout.cells[cols + rows - 2]).toEqual({ col: 0, row: 0 });
		expect(layout.cells[2 * cols + rows - 3]).toEqual({ col: cols - 1, row: 0 });
	});
	it("rejects geometries that cannot hold 28 perimeter cells", () => {
		expect(() => perimeterLayout(8, 7)).toThrow(RangeError);
	});
	it("picks landscape / square / portrait by aspect", () => {
		expect(layoutForAspect(1440 / 900)).toEqual(perimeterLayout(10, 6));
		expect(layoutForAspect(1)).toEqual(perimeterLayout(8, 8));
		expect(layoutForAspect(390 / 844)).toEqual(perimeterLayout(6, 10));
	});
});
