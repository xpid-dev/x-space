import { describe, expect, it } from "vitest";
import { colsForAspect, ringPosition } from "./geometry";

describe("ringPosition", () => {
	it("places all 28 indices on unique cells for every C+R=16 geometry", () => {
		for (let cols = 6; cols <= 11; cols++) {
			const rows = 16 - cols;
			const cells = new Set<string>();
			for (let index = 0; index < 28; index++) {
				const cell = ringPosition(index, cols, rows);
				expect(cell.row).toBeGreaterThanOrEqual(1);
				expect(cell.row).toBeLessThanOrEqual(rows);
				expect(cell.col).toBeGreaterThanOrEqual(1);
				expect(cell.col).toBeLessThanOrEqual(cols);
				cells.add(`${cell.row},${cell.col}`);
			}
			expect(cells.size).toBe(28);
		}
	});

	it("starts at bottom-right and walks clockwise", () => {
		expect(ringPosition(0, 8, 8)).toEqual({ row: 8, col: 8 });
		expect(ringPosition(7, 8, 8)).toEqual({ row: 8, col: 1 });
		expect(ringPosition(14, 8, 8)).toEqual({ row: 1, col: 1 });
		expect(ringPosition(21, 8, 8)).toEqual({ row: 1, col: 8 });
		expect(ringPosition(27, 8, 8)).toEqual({ row: 7, col: 8 });
	});

	it("clamps column count to 6..11", () => {
		expect(colsForAspect(0.2)).toBe(6);
		expect(colsForAspect(4)).toBe(11);
		expect(colsForAspect(1)).toBe(8);
	});
});
