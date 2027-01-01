import { describe, expect, it } from "vitest";
import { pickShape, ringPosition } from "./geometry";

describe("ringPosition", () => {
	it.each([
		[11, 5],
		[9, 7],
		[8, 8],
		[7, 9],
		[6, 10],
	])("covers all 28 cells uniquely for %ix%i", (cols, rows) => {
		const seen = new Set<string>();
		for (let i = 0; i < 28; i += 1) {
			const p = ringPosition(i, cols, rows);
			expect(p.row).toBeGreaterThanOrEqual(0);
			expect(p.row).toBeLessThan(rows);
			expect(p.col).toBeGreaterThanOrEqual(0);
			expect(p.col).toBeLessThan(cols);
			seen.add(`${p.row},${p.col}`);
		}
		expect(seen.size).toBe(28);
	});
	it("places corners correctly on 8x8", () => {
		expect(ringPosition(0, 8, 8)).toEqual({ row: 7, col: 7 });
		expect(ringPosition(7, 8, 8)).toEqual({ row: 7, col: 0 });
		expect(ringPosition(14, 8, 8)).toEqual({ row: 0, col: 0 });
		expect(ringPosition(21, 8, 8)).toEqual({ row: 0, col: 7 });
	});
	it("picks non-square shapes for wide/portrait aspects", () => {
		expect(pickShape(16 / 9)).toEqual({ cols: 11, rows: 5 });
		expect(pickShape(390 / 844)).toEqual({ cols: 6, rows: 10 });
	});
});
