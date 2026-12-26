import { describe, expect, it } from "vitest";
import { GRID_COLS, GRID_ROWS, gridCellForIndex, HUD_VOID, isPerimeterCell } from "./geometry";

describe("gridCellForIndex", () => {
	it("places the canonical corners at the grid corners", () => {
		expect(gridCellForIndex(0)).toEqual({ col: 7, row: 7 });
		expect(gridCellForIndex(7)).toEqual({ col: 0, row: 7 });
		expect(gridCellForIndex(14)).toEqual({ col: 0, row: 0 });
		expect(gridCellForIndex(21)).toEqual({ col: 7, row: 0 });
	});

	it("maps every ring index to a unique perimeter cell", () => {
		const cells = Array.from({ length: 28 }, (_, i) => gridCellForIndex(i));
		expect(new Set(cells.map((c) => `${c.col},${c.row}`)).size).toBe(28);
		for (const cell of cells) {
			expect(isPerimeterCell(cell)).toBe(true);
			expect(cell.col).toBeGreaterThanOrEqual(0);
			expect(cell.col).toBeLessThan(GRID_COLS);
			expect(cell.row).toBeGreaterThanOrEqual(0);
			expect(cell.row).toBeLessThan(GRID_ROWS);
		}
	});

	it("keeps the interior 6×6 void free of tiles", () => {
		for (let i = 0; i < 28; i++) {
			const { col, row } = gridCellForIndex(i);
			expect(col === 0 || col === GRID_COLS - 1 || row === 0 || row === GRID_ROWS - 1).toBe(true);
		}
	});

	it("HUD void spans only interior cells (CSS grid lines 2..8)", () => {
		expect(HUD_VOID).toEqual({ startRow: 2, startCol: 2, endRow: 8, endCol: 8 });
	});

	it("rejects out-of-range indices", () => {
		expect(() => gridCellForIndex(-1)).toThrow(RangeError);
		expect(() => gridCellForIndex(28)).toThrow(RangeError);
	});
});
