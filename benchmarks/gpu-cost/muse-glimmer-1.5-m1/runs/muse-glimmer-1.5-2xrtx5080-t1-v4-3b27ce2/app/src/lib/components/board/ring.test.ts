import { describe, expect, it } from "vitest";
import { tilePlacement } from "./ring";

describe("tilePlacement", () => {
	it("places corners at the four grid corners", () => {
		expect(tilePlacement(0)).toEqual({ col: 8, row: 8 });
		expect(tilePlacement(7)).toEqual({ col: 1, row: 8 });
		expect(tilePlacement(14)).toEqual({ col: 1, row: 1 });
		expect(tilePlacement(21)).toEqual({ col: 8, row: 1 });
	});
	it("places all 28 tiles uniquely on the perimeter", () => {
		const seen = new Set<string>();
		for (let i = 0; i < 28; i++) {
			const { col, row } = tilePlacement(i);
			expect(col).toBeGreaterThanOrEqual(1);
			expect(col).toBeLessThanOrEqual(8);
			expect(row).toBeGreaterThanOrEqual(1);
			expect(row).toBeLessThanOrEqual(8);
			expect(col === 1 || col === 8 || row === 1 || row === 8).toBe(true);
			seen.add(`${col},${row}`);
		}
		expect(seen.size).toBe(28);
	});
	it("wraps indices", () => {
		expect(tilePlacement(28)).toEqual(tilePlacement(0));
		expect(tilePlacement(-1)).toEqual(tilePlacement(27));
	});
});
