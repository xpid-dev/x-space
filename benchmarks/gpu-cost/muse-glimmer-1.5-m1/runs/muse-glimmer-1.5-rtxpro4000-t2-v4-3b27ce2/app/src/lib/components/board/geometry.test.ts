import { describe, expect, it } from "vitest";
import { pickGrid, ringPlacement } from "./geometry.js";

describe("ringPlacement", () => {
	it("places 28 distinct perimeter cells for every rows+cols=16 grid", () => {
		for (const [rows, cols] of [
			[6, 10],
			[7, 9],
			[8, 8],
			[12, 4],
		] as const) {
			const cells = ringPlacement(rows, cols);
			expect(cells).toHaveLength(28);
			expect(new Set(cells.map((c) => `${c.row},${c.col}`)).size).toBe(28);
			expect(cells.every((c) => c.row >= 0 && c.row < rows && c.col >= 0 && c.col < cols)).toBe(
				true,
			);
		}
	});

	it("starts at bottom-right (Earth) and walks the perimeter", () => {
		expect(ringPlacement(8, 8)[0]).toEqual({ row: 7, col: 7 });
		expect(ringPlacement(8, 8)[7]).toEqual({ row: 7, col: 0 });
		expect(ringPlacement(8, 8)[14]).toEqual({ row: 0, col: 0 });
		expect(ringPlacement(8, 8)[21]).toEqual({ row: 0, col: 7 });
		expect(ringPlacement(12, 4)[0]).toEqual({ row: 11, col: 3 });
		expect(ringPlacement(12, 4).at(-1)).toEqual({ row: 10, col: 3 });
	});
});

describe("pickGrid", () => {
	it("uses wide grids for landscape containers", () => {
		expect(pickGrid(1400, 850)).toEqual({ rows: 6, cols: 10 });
		expect(pickGrid(1000, 700)).toEqual({ rows: 7, cols: 9 });
	});

	it("uses 8x8 for undocked portrait containers", () => {
		expect(pickGrid(760, 1000)).toEqual({ rows: 8, cols: 8 });
		expect(pickGrid(390, 560)).toEqual({ rows: 8, cols: 8 });
	});

	it("uses 4 wide columns for docked narrow tall viewports (QA-1)", () => {
		// 390x844 phone: board area ~374x516-560 — 8 cols would be ~44px tiles
		// that truncate two-word names. The 12x4 grid itself shifts container
		// height by ~30px, so the decision must be height-threshold-free
		// (516 and 550 must both pick 12x4, or the layout oscillates).
		expect(pickGrid(374, 516, true)).toEqual({ rows: 12, cols: 4 });
		expect(pickGrid(374, 560, true)).toEqual({ rows: 12, cols: 4 });
		expect(pickGrid(374, 844, true)).toEqual({ rows: 12, cols: 4 });
	});

	it("does not use 4 columns when docked but too short for 12 rows", () => {
		expect(pickGrid(374, 400, true)).toEqual({ rows: 8, cols: 8 });
	});

	it("never returns a grid whose perimeter is not 28", () => {
		for (const [w, h, d] of [
			[1440, 900, false],
			[768, 1024, false],
			[390, 844, true],
			[374, 560, true],
		] as const) {
			const { rows, cols } = pickGrid(w, h, d);
			expect(2 * rows + 2 * cols - 4).toBe(28);
		}
	});
});
