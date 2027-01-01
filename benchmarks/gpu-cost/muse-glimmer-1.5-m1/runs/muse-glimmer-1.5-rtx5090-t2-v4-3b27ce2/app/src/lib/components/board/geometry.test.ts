import { describe, expect, it } from "vitest";
import { chooseDims, ringPlacement } from "./geometry";

describe("ringPlacement", () => {
	it.each([
		[8, 8],
		[10, 6],
		[9, 7],
		[6, 10],
		[7, 9],
	])("places exactly 28 unique in-bounds cells for %ix%i", (cols, rows) => {
		const cells = ringPlacement(cols, rows);
		expect(cells).toHaveLength(28);
		expect(new Set(cells.map((c) => `${c.col},${c.row}`)).size).toBe(28);
		for (const c of cells) {
			expect(c.col).toBeGreaterThanOrEqual(0);
			expect(c.col).toBeLessThan(cols);
			expect(c.row).toBeGreaterThanOrEqual(0);
			expect(c.row).toBeLessThan(rows);
			expect(c.col === 0 || c.col === cols - 1 || c.row === 0 || c.row === rows - 1).toBe(true);
		}
	});

	it("starts bottom-right and corners derive from dimensions", () => {
		const cells = ringPlacement(10, 6);
		expect(cells[0]).toEqual({ col: 9, row: 5 });
		expect(cells[9]).toEqual({ col: 0, row: 5 }); // bottom-left
		expect(cells[14]).toEqual({ col: 0, row: 0 }); // top-left
		expect(cells[23]).toEqual({ col: 9, row: 0 }); // top-right
	});

	it("square layout corners are 0/7/14/21", () => {
		const cells = ringPlacement(8, 8);
		expect(cells[0]).toEqual({ col: 7, row: 7 });
		expect(cells[7]).toEqual({ col: 0, row: 7 });
		expect(cells[14]).toEqual({ col: 0, row: 0 });
		expect(cells[21]).toEqual({ col: 7, row: 0 });
	});
});

describe("chooseDims", () => {
	it("keeps cols+rows=16 across aspects", () => {
		for (const [w, h] of [
			[1440, 900],
			[768, 1024],
			[390, 844],
			[1000, 1000],
			[500, 800],
		] as const) {
			const dims = chooseDims(w, h);
			expect(dims.cols + dims.rows).toBe(16);
		}
	});
});
