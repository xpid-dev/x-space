import { describe, expect, it } from "vitest";
import { computeBoardGeometry, positionForIndex } from "./geometry";

describe("positionForIndex", () => {
	it("places corners on the four grid corners", () => {
		expect(positionForIndex(0)).toEqual({ col: 8, row: 8 });
		expect(positionForIndex(7)).toEqual({ col: 1, row: 8 });
		expect(positionForIndex(14)).toEqual({ col: 1, row: 1 });
		expect(positionForIndex(21)).toEqual({ col: 8, row: 1 });
		expect(positionForIndex(27)).toEqual({ col: 8, row: 7 });
	});
	it("covers every cell on the perimeter exactly once", () => {
		const cells = new Set<string>();
		for (let i = 0; i < 28; i++) {
			const { col, row } = positionForIndex(i);
			cells.add(`${col},${row}`);
			expect(col >= 1 && col <= 8 && row >= 1 && row <= 8).toBe(true);
		}
		expect(cells.size).toBe(28);
	});
	it("rejects out-of-range indices", () => {
		expect(() => positionForIndex(28)).toThrow(RangeError);
	});
});

describe("computeBoardGeometry", () => {
	it("derives cell and interior size from container aspect", () => {
		expect(computeBoardGeometry(1440, 900)).toEqual({
			tileWidth: 180,
			tileHeight: 112.5,
			interiorWidth: 1080,
			interiorHeight: 675,
		});
		const phone = computeBoardGeometry(390, 844);
		expect(phone.interiorWidth).toBeCloseTo(292.5);
		expect(phone.interiorHeight).toBeCloseTo(633);
	});
});
