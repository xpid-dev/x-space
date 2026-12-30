import { describe, expect, it } from "vitest";
import { cellFor, centerVoid, ringGeometryFor, streakGeometry } from "./geometry";

describe("ringGeometryFor", () => {
	it("fills a landscape desktop with a wide ring of near-square cells", () => {
		// 1440×900 → aspect 1.6; 10×6 gives 144×150 cells.
		expect(ringGeometryFor(1440 / 900)).toEqual({ cols: 10, rows: 6 });
	});

	it("reflows to a tall ring on a phone", () => {
		// 390×844 → aspect ≈ 0.462; 5×11 gives ~78×77 cells.
		expect(ringGeometryFor(390 / 844)).toEqual({ cols: 5, rows: 11 });
	});

	it("picks the balanced 7×9 for tablet portrait", () => {
		expect(ringGeometryFor(768 / 1024)).toEqual({ cols: 7, rows: 9 });
	});

	it("falls back to the reference 8×8 for squares and degenerate inputs", () => {
		expect(ringGeometryFor(1)).toEqual({ cols: 8, rows: 8 });
		expect(ringGeometryFor(0)).toEqual({ cols: 8, rows: 8 });
		expect(ringGeometryFor(Number.NaN)).toEqual({ cols: 8, rows: 8 });
	});

	it("always yields a perimeter holding exactly 28 cells", () => {
		for (const aspect of [0.3, 0.462, 0.75, 1, 1.6, 2.4]) {
			const { cols, rows } = ringGeometryFor(aspect);
			expect(2 * (cols + rows) - 4).toBe(28);
		}
	});
});

describe("cellFor", () => {
	it("places Earth bottom-right and walks the ring clockwise for 8×8", () => {
		expect(cellFor(0, 8, 8)).toEqual({ col: 8, row: 8 });
		expect(cellFor(3, 8, 8)).toEqual({ col: 5, row: 8 });
		expect(cellFor(7, 8, 8)).toEqual({ col: 1, row: 8 });
		expect(cellFor(10, 8, 8)).toEqual({ col: 1, row: 5 });
		expect(cellFor(14, 8, 8)).toEqual({ col: 1, row: 1 });
		expect(cellFor(17, 8, 8)).toEqual({ col: 4, row: 1 });
		expect(cellFor(21, 8, 8)).toEqual({ col: 8, row: 1 });
		expect(cellFor(24, 8, 8)).toEqual({ col: 8, row: 4 });
		expect(cellFor(27, 8, 8)).toEqual({ col: 8, row: 7 });
	});

	it("preserves clockwise order and unique cells on every candidate grid", () => {
		for (const { cols, rows } of [
			{ cols: 10, rows: 6 },
			{ cols: 9, rows: 7 },
			{ cols: 8, rows: 8 },
			{ cols: 7, rows: 9 },
			{ cols: 6, rows: 10 },
			{ cols: 5, rows: 11 },
		]) {
			const seen = new Set<string>();
			for (let index = 0; index < 28; index += 1) {
				const { col, row } = cellFor(index, cols, rows);
				expect(col).toBeGreaterThanOrEqual(1);
				expect(col).toBeLessThanOrEqual(cols);
				expect(row).toBeGreaterThanOrEqual(1);
				expect(row).toBeLessThanOrEqual(rows);
				const key = `${col}:${row}`;
				expect(seen.has(key)).toBe(false);
				seen.add(key);
			}
			expect(seen.size).toBe(28);
		}
	});

	it("keeps spaces 27 and 0 adjacent (ring closure) on wide grids", () => {
		const last = cellFor(27, 10, 6);
		const first = cellFor(0, 10, 6);
		expect(last.col).toBe(first.col);
		expect(Math.abs(last.row - first.row)).toBe(1);
	});
});

describe("centerVoid", () => {
	it("reserves the interior cells for the HUD on every grid", () => {
		expect(centerVoid(10, 6)).toEqual({ colStart: 2, colSpan: 8, rowStart: 2, rowSpan: 4 });
		expect(centerVoid(5, 11)).toEqual({ colStart: 2, colSpan: 3, rowStart: 2, rowSpan: 9 });
	});
});

describe("streakGeometry", () => {
	// M5 REV-1 regression: the wormhole warp streak bar must span the board axis
	// between the two wormhole cells, anchored at the origin tile's centre.
	it("spans Wormhole Alpha (7) → Beta (21) on the reference 8×8 grid", () => {
		// cellFor(7) = (col 1, row 8); cellFor(21) = (col 8, row 1) on 8×8.
		const streak = streakGeometry(7, 21, 8, 8, 800, 800);
		expect(streak.left).toBeCloseTo(50);
		expect(streak.top).toBeCloseTo(750);
		expect(streak.angle).toBeCloseTo(-Math.PI / 4);
		expect(streak.length).toBeCloseTo(700 * Math.SQRT2);
	});

	it("reverses anchor and angle for Beta (21) → Alpha (7) with equal length", () => {
		const forward = streakGeometry(7, 21, 8, 8, 800, 800);
		const reverse = streakGeometry(21, 7, 8, 8, 800, 800);
		expect(reverse.left).toBeCloseTo(forward.left + 700);
		expect(reverse.top).toBeCloseTo(forward.top - 700);
		// atan2 flips both signs on reversal → the bar points 180° the other way.
		expect(reverse.angle).toBeCloseTo(forward.angle + Math.PI);
		expect(reverse.length).toBeCloseTo(forward.length);
	});

	it("keeps every wormhole pair inside the board on all candidate grids", () => {
		for (const { cols, rows } of [
			{ cols: 10, rows: 6 },
			{ cols: 9, rows: 7 },
			{ cols: 8, rows: 8 },
			{ cols: 7, rows: 9 },
			{ cols: 6, rows: 10 },
			{ cols: 5, rows: 11 },
		]) {
			const width = 640;
			const height = 900;
			const pairs: readonly (readonly [number, number])[] = [
				[7, 21],
				[21, 7],
			];
			for (const [from, to] of pairs) {
				const streak = streakGeometry(from, to, cols, rows, width, height);
				expect(Number.isFinite(streak.angle)).toBe(true);
				expect(streak.length).toBeGreaterThan(0);
				expect(streak.left).toBeGreaterThanOrEqual(0);
				expect(streak.left).toBeLessThanOrEqual(width);
				expect(streak.top).toBeGreaterThanOrEqual(0);
				expect(streak.top).toBeLessThanOrEqual(height);
			}
		}
	});

	it("degrades safely to zero geometry for degenerate inputs", () => {
		const zero = streakGeometry(7, 21, 8, 8, 0, 0);
		expect(zero).toEqual({ left: 0, top: 0, angle: 0, length: 0 });
		const same = streakGeometry(7, 7, 8, 8, 800, 800);
		expect(same.length).toBe(0);
		expect(same.angle).toBe(0);
	});
});
