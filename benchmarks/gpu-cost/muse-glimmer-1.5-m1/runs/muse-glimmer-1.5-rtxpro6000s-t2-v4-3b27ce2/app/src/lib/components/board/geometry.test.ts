import { describe, expect, it } from "vitest";
import { ringToGrid } from "./geometry.js";

describe("ringToGrid", () => {
	it("places corners at the four perimeter corners", () => {
		expect(ringToGrid(0)).toEqual({ row: 7, col: 7 }); // bottom-right
		expect(ringToGrid(7)).toEqual({ row: 7, col: 0 }); // bottom-left
		expect(ringToGrid(14)).toEqual({ row: 0, col: 0 }); // top-left
		expect(ringToGrid(21)).toEqual({ row: 0, col: 7 }); // top-right
	});

	it("is a bijection over the 28 perimeter cells", () => {
		const cells = Array.from({ length: 28 }, (_, i) => ringToGrid(i));
		expect(new Set(cells.map((c) => `${c.row},${c.col}`)).size).toBe(28);
		for (const c of cells) {
			expect(c.row >= 0 && c.row < 8 && c.col >= 0 && c.col < 8).toBe(true);
			// Perimeter only: row 0/7 or col 0/7.
			expect(c.row === 0 || c.row === 7 || c.col === 0 || c.col === 7).toBe(true);
		}
	});

	it("walks clockwise: bottom row right->left, then left, top, right", () => {
		expect(ringToGrid(1)).toEqual({ row: 7, col: 6 });
		expect(ringToGrid(8)).toEqual({ row: 6, col: 0 });
		expect(ringToGrid(15)).toEqual({ row: 0, col: 1 });
		expect(ringToGrid(22)).toEqual({ row: 1, col: 7 });
		expect(ringToGrid(27)).toEqual({ row: 6, col: 7 });
	});

	it("throws out of range", () => {
		expect(() => ringToGrid(28)).toThrow(RangeError);
		expect(() => ringToGrid(-1)).toThrow(RangeError);
	});
});
