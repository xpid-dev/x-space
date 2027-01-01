import { describe, expect, it } from "vitest";
import { cellForIndex } from "./geometry";

describe("cellForIndex", () => {
	it("maps all 28 spaces to unique perimeter cells in the 8x8 grid", () => {
		const cells = Array.from({ length: 28 }, (_, index) => cellForIndex(index));
		for (const cell of cells) {
			expect(cell.col).toBeGreaterThanOrEqual(1);
			expect(cell.col).toBeLessThanOrEqual(8);
			expect(cell.row).toBeGreaterThanOrEqual(1);
			expect(cell.row).toBeLessThanOrEqual(8);
			// Perimeter only: interior (cols/rows 2..7) is reserved for the deck.
			expect(cell.col === 1 || cell.col === 8 || cell.row === 1 || cell.row === 8).toBe(true);
		}
		expect(new Set(cells.map((c) => `${c.col},${c.row}`)).size).toBe(28);
	});

	it("keeps the canonical corners: 0 bottom-right, 7 bottom-left, 14 top-left, 21 top-right", () => {
		expect(cellForIndex(0)).toEqual({ col: 8, row: 8 });
		expect(cellForIndex(7)).toEqual({ col: 1, row: 8 });
		expect(cellForIndex(14)).toEqual({ col: 1, row: 1 });
		expect(cellForIndex(21)).toEqual({ col: 8, row: 1 });
	});

	it("walks each edge consecutively without skipping or duplicating a cell", () => {
		expect(cellForIndex(15)).toEqual({ col: 2, row: 1 }); // Black Hole's successor, not its cell
		expect(cellForIndex(22)).toEqual({ col: 8, row: 2 });
		expect(cellForIndex(27)).toEqual({ col: 8, row: 7 });
	});
});
