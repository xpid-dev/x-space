import { describe, expect, it } from "vitest";
import { GRID_COLS, GRID_ROWS, ringPosition } from "./geometry";

describe("ringPosition", () => {
	it("maps every ring index to a distinct perimeter cell", () => {
		const cells = Array.from({ length: 28 }, (_, i) => ringPosition(i));
		const keys = cells.map((c) => `${c.col},${c.row}`);
		expect(new Set(keys).size).toBe(28);
		for (const cell of cells) {
			expect(cell.col).toBeGreaterThanOrEqual(1);
			expect(cell.col).toBeLessThanOrEqual(GRID_COLS);
			expect(cell.row).toBeGreaterThanOrEqual(1);
			expect(cell.row).toBeLessThanOrEqual(GRID_ROWS);
			// Perimeter only: on the outer ring, never in the HUD void.
			expect(
				cell.col === 1 || cell.col === GRID_COLS || cell.row === 1 || cell.row === GRID_ROWS,
			).toBe(true);
		}
	});

	it("places the four corners at 0/7/14/21", () => {
		expect(ringPosition(0)).toEqual({ col: 8, row: 8 });
		expect(ringPosition(7)).toEqual({ col: 1, row: 8 });
		expect(ringPosition(14)).toEqual({ col: 1, row: 1 });
		expect(ringPosition(21)).toEqual({ col: 8, row: 1 });
	});

	it("walks the top and right edges without gaps or duplicates", () => {
		expect(ringPosition(15)).toEqual({ col: 2, row: 1 });
		expect(ringPosition(20)).toEqual({ col: 7, row: 1 });
		expect(ringPosition(22)).toEqual({ col: 8, row: 2 });
		expect(ringPosition(27)).toEqual({ col: 8, row: 7 });
		expect(ringPosition(8)).toEqual({ col: 1, row: 7 });
		expect(ringPosition(1)).toEqual({ col: 7, row: 8 });
	});
});
