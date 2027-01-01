import { describe, expect, it } from "vitest";
import { ringCoordinates } from "./geometry";

function cells(cols: number, rows: number) {
	return Array.from({ length: 28 }, (_, i) => ringCoordinates(i, cols, rows));
}

function assertRing(cols: number, rows: number) {
	const placed = cells(cols, rows);
	// Every index lands exactly once, inside the grid.
	expect(new Set(placed.map((c) => `${c.row},${c.col}`)).size).toBe(28);
	for (const c of placed) {
		expect(c.row).toBeGreaterThanOrEqual(0);
		expect(c.row).toBeLessThan(rows);
		expect(c.col).toBeGreaterThanOrEqual(0);
		expect(c.col).toBeLessThan(cols);
	}
	// Consecutive spaces (incl. 27 -> 0) are adjacent perimeter cells.
	for (let i = 0; i < 28; i++) {
		const a = placed[i];
		const b = placed[(i + 1) % 28];
		if (!a || !b) throw new Error(`missing ring cell ${i}`);
		expect(Math.abs(a.row - b.row) + Math.abs(a.col - b.col)).toBe(1);
	}
	return placed;
}

describe("ringCoordinates 8×8 (desktop/tablet)", () => {
	it("matches the established corner mapping", () => {
		expect(ringCoordinates(0)).toEqual({ row: 7, col: 7 });
		expect(ringCoordinates(7)).toEqual({ row: 7, col: 0 });
		expect(ringCoordinates(14)).toEqual({ row: 0, col: 0 });
		expect(ringCoordinates(21)).toEqual({ row: 0, col: 7 });
		expect(ringCoordinates(27)).toEqual({ row: 6, col: 7 });
		expect(ringCoordinates(1)).toEqual({ row: 7, col: 6 });
		expect(ringCoordinates(8)).toEqual({ row: 6, col: 0 });
	});

	it("covers the perimeter exactly once with adjacent steps", () => {
		assertRing(8, 8);
	});
});

describe("ringCoordinates 6×10 (mobile)", () => {
	it("places Earth bottom-right, Black Hole top-left, The Moon beside Earth", () => {
		expect(ringCoordinates(0, 6, 10)).toEqual({ row: 9, col: 5 });
		expect(ringCoordinates(14, 6, 10)).toEqual({ row: 0, col: 0 });
		expect(ringCoordinates(27, 6, 10)).toEqual({ row: 8, col: 5 });
		expect(ringCoordinates(21, 6, 10)).toEqual({ row: 2, col: 5 });
	});

	it("covers the perimeter exactly once with adjacent steps", () => {
		assertRing(6, 10);
	});
});
