import { describe, expect, it } from "vitest";
import { chooseGeometry, perimeterCell } from "./geometry.js";

describe("perimeterCell", () => {
	it("covers every cell exactly once for 8x8 and 10x6", () => {
		for (const [cols, rows] of [
			[8, 8],
			[10, 6],
			[6, 10],
		] as const) {
			const cells = new Set<string>();
			for (let i = 0; i < 28; i++) {
				const cell = perimeterCell(i, cols, rows);
				expect(cell.row).toBeGreaterThanOrEqual(1);
				expect(cell.row).toBeLessThanOrEqual(rows);
				expect(cell.col).toBeGreaterThanOrEqual(1);
				expect(cell.col).toBeLessThanOrEqual(cols);
				cells.add(`${cell.row},${cell.col}`);
			}
			expect(cells.size).toBe(28);
		}
	});

	it("places corners correctly on 8x8 (0, 7, 14, 21)", () => {
		expect(perimeterCell(0, 8, 8)).toEqual({ row: 8, col: 8 });
		expect(perimeterCell(7, 8, 8)).toEqual({ row: 8, col: 1 });
		expect(perimeterCell(14, 8, 8)).toEqual({ row: 1, col: 1 });
		expect(perimeterCell(21, 8, 8)).toEqual({ row: 1, col: 8 });
	});

	it("keeps ring indices fixed on 10x6 (geometric corners 0, 9, 14, 23)", () => {
		expect(perimeterCell(0, 10, 6)).toEqual({ row: 6, col: 10 });
		expect(perimeterCell(9, 10, 6)).toEqual({ row: 6, col: 1 });
		expect(perimeterCell(14, 10, 6)).toEqual({ row: 1, col: 1 });
		expect(perimeterCell(23, 10, 6)).toEqual({ row: 1, col: 10 });
		expect(perimeterCell(24, 10, 6)).toEqual({ row: 2, col: 10 });
		// Special ring indices stay on their edge tiles, not geometric corners.
		expect(perimeterCell(7, 10, 6)).toEqual({ row: 6, col: 3 });
		expect(perimeterCell(21, 10, 6)).toEqual({ row: 1, col: 8 });
	});

	it("places corners on 6x10 (0, 5, 14, 19)", () => {
		expect(perimeterCell(0, 6, 10)).toEqual({ row: 10, col: 6 });
		expect(perimeterCell(5, 6, 10)).toEqual({ row: 10, col: 1 });
		expect(perimeterCell(14, 6, 10)).toEqual({ row: 1, col: 1 });
		expect(perimeterCell(19, 6, 10)).toEqual({ row: 1, col: 6 });
	});

	it("walks clockwise: each step moves to an adjacent cell", () => {
		for (let i = 0; i < 28; i++) {
			const a = perimeterCell(i, 8, 8);
			const b = perimeterCell((i + 1) % 28, 8, 8);
			expect(Math.abs(a.row - b.row) + Math.abs(a.col - b.col)).toBe(1);
		}
	});

	it("rejects bad geometry and indices", () => {
		expect(() => perimeterCell(0, 9, 9)).toThrow(RangeError);
		expect(() => perimeterCell(28, 8, 8)).toThrow(RangeError);
	});
});

describe("chooseGeometry", () => {
	it("uses 10x6 for landscape and 8x8 otherwise", () => {
		expect(chooseGeometry(1440 / 900)).toEqual({ cols: 10, rows: 6 });
		expect(chooseGeometry(1.25)).toEqual({ cols: 10, rows: 6 });
		expect(chooseGeometry(768 / 1024)).toEqual({ cols: 6, rows: 10 });
		expect(chooseGeometry(390 / 844)).toEqual({ cols: 6, rows: 10 });
		expect(chooseGeometry(1)).toEqual({ cols: 8, rows: 8 });
	});
});
