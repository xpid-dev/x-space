import { describe, expect, it } from "vitest";
import { gridPosition, stepPath } from "./boardGeometry.js";

describe("gridPosition", () => {
	it("maps all 28 indices to unique cells with corners on grid corners", () => {
		const cells = new Set<string>();
		for (let i = 0; i < 28; i++) {
			const { col, row } = gridPosition(i);
			expect(col).toBeGreaterThanOrEqual(1);
			expect(col).toBeLessThanOrEqual(8);
			expect(row).toBeGreaterThanOrEqual(1);
			expect(row).toBeLessThanOrEqual(8);
			cells.add(`${col},${row}`);
		}
		expect(cells.size).toBe(28);
		expect(gridPosition(0)).toEqual({ col: 8, row: 8 });
		expect(gridPosition(7)).toEqual({ col: 1, row: 8 });
		expect(gridPosition(14)).toEqual({ col: 1, row: 1 });
		expect(gridPosition(21)).toEqual({ col: 8, row: 1 });
	});
	it("rejects out-of-range indices", () => {
		expect(() => gridPosition(28)).toThrow(RangeError);
		expect(() => gridPosition(-1)).toThrow(RangeError);
	});
	it("stepPath wraps around the ring", () => {
		expect(stepPath(26, 4)).toEqual([27, 0, 1, 2]);
		expect(stepPath(0, 2)).toEqual([1, 2]);
	});
});
