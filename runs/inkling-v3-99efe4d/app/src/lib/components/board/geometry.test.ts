import { describe, expect, it } from "vitest";
import { cellCenter, GRID, spaceCell, tokenCell } from "./geometry";

describe("geometry", () => {
	it("keeps corners at spec positions", () => {
		expect(spaceCell(0)).toEqual({ row: 7, col: 7 }); // Earth — bottom-right
		expect(spaceCell(7)).toEqual({ row: 7, col: 0 }); // Wormhole Alpha — bottom-left
		expect(spaceCell(14)).toEqual({ row: 0, col: 0 }); // Black Hole — top-left
		expect(spaceCell(21)).toEqual({ row: 0, col: 7 }); // Wormhole Beta — top-right
	});

	it("maps all 28 spaces to distinct cells on the 8×8 ring", () => {
		const seen = new Set<string>();
		for (let i = 0; i < 28; i++) {
			const cell = spaceCell(i);
			expect(cell.row).toBeGreaterThanOrEqual(0);
			expect(cell.row).toBeLessThan(GRID);
			expect(cell.col).toBeGreaterThanOrEqual(0);
			expect(cell.col).toBeLessThan(GRID);
			// Only ring cells: row 0/7 or col 0/7
			expect(cell.row === 0 || cell.row === 7 || cell.col === 0 || cell.col === 7).toBe(true);
			const key = `${cell.row}:${cell.col}`;
			expect(seen.has(key)).toBe(false);
			seen.add(key);
		}
		expect(seen.size).toBe(28);
	});

	it("walks Earth → Alpha along the bottom edge right-to-left", () => {
		expect(spaceCell(1)).toEqual({ row: 7, col: 6 });
		expect(spaceCell(6)).toEqual({ row: 7, col: 1 });
	});

	it("walks Alpha → Black Hole up the left edge", () => {
		expect(spaceCell(8)).toEqual({ row: 6, col: 0 });
		expect(spaceCell(13)).toEqual({ row: 1, col: 0 });
	});

	it("walks Black Hole → Beta along the top edge left-to-right", () => {
		expect(spaceCell(15)).toEqual({ row: 0, col: 1 });
		expect(spaceCell(20)).toEqual({ row: 0, col: 6 });
	});

	it("walks Beta → Earth down the right edge", () => {
		expect(spaceCell(22)).toEqual({ row: 1, col: 7 });
		expect(spaceCell(27)).toEqual({ row: 6, col: 7 });
	});

	it("rejects unknown indices", () => {
		expect(() => spaceCell(-1)).toThrow(RangeError);
		expect(() => spaceCell(28)).toThrow(RangeError);
	});

	it("computes cell centers as percent of the container", () => {
		expect(cellCenter(spaceCell(0))).toEqual({ x: 93.75, y: 93.75 });
		expect(cellCenter(spaceCell(14))).toEqual({ x: 6.25, y: 6.25 });
	});

	it("places players 0–3 in the 2×2 token sub-grid without overlap", () => {
		const seen = new Set<string>();
		for (let p = 0; p < 4; p++) {
			const cell = tokenCell(p);
			const key = `${cell.row}:${cell.col}`;
			expect(seen.has(key)).toBe(false);
			seen.add(key);
		}
		expect(seen.size).toBe(4);
	});
});
