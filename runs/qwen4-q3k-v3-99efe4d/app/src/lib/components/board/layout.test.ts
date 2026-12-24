import { describe, expect, it } from "vitest";
import { cellForIndex, GRID_SIZE } from "./layout";

/**
 * Regression cover for the ring → grid mapping. The off-by-one that stacked
 * Pluto on Wormhole Beta (and left a hole in the ring) fails uniqueness and
 * adjacency here, so it can never ship again.
 */
describe("cellForIndex", () => {
	it("maps all 28 ring indices to unique perimeter cells", () => {
		const seen = new Set<string>();
		for (let i = 0; i < 28; i++) {
			const { row, col } = cellForIndex(i);
			const key = `${row}:${col}`;
			expect(seen.has(key), `duplicate cell for index ${i}`).toBe(false);
			seen.add(key);
			const onPerimeter = row === 1 || row === GRID_SIZE || col === 1 || col === GRID_SIZE;
			expect(onPerimeter, `index ${i} is off-perimeter`).toBe(true);
		}
		expect(seen.size).toBe(28);
	});

	it("puts the four corners on the grid corners, clockwise from bottom-right", () => {
		expect(cellForIndex(0)).toEqual({ row: GRID_SIZE, col: GRID_SIZE }); // Earth
		expect(cellForIndex(7)).toEqual({ row: GRID_SIZE, col: 1 }); // Wormhole Alpha
		expect(cellForIndex(14)).toEqual({ row: 1, col: 1 }); // Black Hole
		expect(cellForIndex(21)).toEqual({ row: 1, col: GRID_SIZE }); // Wormhole Beta
	});

	it("keeps consecutive ring indices grid-adjacent (a closed clockwise ring)", () => {
		for (let i = 0; i < 28; i++) {
			const a = cellForIndex(i);
			const b = cellForIndex((i + 1) % 28);
			const distance = Math.abs(a.row - b.row) + Math.abs(a.col - b.col);
			expect(distance, `indices ${i} → ${(i + 1) % 28} are not adjacent`).toBe(1);
		}
	});

	it("normalizes out-of-range indices defensively", () => {
		expect(cellForIndex(28)).toEqual(cellForIndex(0));
		expect(cellForIndex(-1)).toEqual(cellForIndex(27));
	});
});
