import { describe, expect, it } from "vitest";
import { dimsForAspect, positionFor } from "./layout";

describe("dimsForAspect", () => {
	it("keeps cols + rows = 16 for every geometry", () => {
		for (const dims of [
			dimsForAspect(1440, 900),
			dimsForAspect(390, 844),
			dimsForAspect(768, 1024),
			dimsForAspect(1000, 1000),
		]) {
			expect(dims.cols + dims.rows).toBe(16);
		}
	});
	it("widens landscape, tallens portrait, squares near 1:1", () => {
		expect(dimsForAspect(1440, 900)).toEqual({ cols: 10, rows: 6 });
		expect(dimsForAspect(390, 844)).toEqual({ cols: 6, rows: 10 });
		expect(dimsForAspect(1000, 1000)).toEqual({ cols: 8, rows: 8 });
	});
});

describe("positionFor", () => {
	it("places ring corners 0/7/14/21 at grid corners in 8x8", () => {
		const dims = { cols: 8, rows: 8 };
		expect(positionFor(0, dims)).toEqual({ row: 7, col: 7 });
		expect(positionFor(7, dims)).toEqual({ row: 7, col: 0 });
		expect(positionFor(14, dims)).toEqual({ row: 0, col: 0 });
		expect(positionFor(21, dims)).toEqual({ row: 0, col: 7 });
	});

	it.each([
		[10, 6],
		[6, 10],
	] as const)("anchors index 0 at bottom-right on %ix%i", (cols, rows) => {
		expect(positionFor(0, { cols, rows })).toEqual({ row: rows - 1, col: cols - 1 });
	});

	it("covers every perimeter cell exactly once", () => {
		const dims = { cols: 10, rows: 6 };
		const seen = new Set<string>();
		for (let i = 0; i < 28; i++) {
			const cell = positionFor(i, dims);
			seen.add(`${cell.row},${cell.col}`);
			expect(cell.row >= 0 && cell.row < dims.rows && cell.col >= 0 && cell.col < dims.cols).toBe(
				true,
			);
			expect(
				cell.row === 0 ||
					cell.row === dims.rows - 1 ||
					cell.col === 0 ||
					cell.col === dims.cols - 1,
			).toBe(true);
		}
		expect(seen.size).toBe(28);
	});
});
