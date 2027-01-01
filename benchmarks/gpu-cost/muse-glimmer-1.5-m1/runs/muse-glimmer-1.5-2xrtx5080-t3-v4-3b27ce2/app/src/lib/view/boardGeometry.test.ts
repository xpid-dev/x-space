import { describe, expect, it } from "vitest";
import { perimeterPositions } from "./boardGeometry";

describe("perimeterPositions", () => {
	it("reproduces the legacy 8x8 mapping", () => {
		const cells = perimeterPositions(8, 8);
		expect(cells).toHaveLength(28);
		expect(cells[0]).toEqual({ row: 8, col: 8 }); // Earth, bottom-right
		expect(cells[7]).toEqual({ row: 8, col: 1 }); // Wormhole Alpha, bottom-left
		expect(cells[14]).toEqual({ row: 1, col: 1 }); // Black Hole, top-left
		expect(cells[21]).toEqual({ row: 1, col: 8 }); // Wormhole Beta, top-right
		expect(cells[27]).toEqual({ row: 7, col: 8 }); // The Moon, right edge
		for (let i = 0; i < 28; i += 1) {
			const expected =
				i < 8
					? { row: 8, col: 8 - i }
					: i < 15
						? { row: 8 - (i - 7), col: 1 }
						: i < 22
							? { row: 1, col: i - 13 }
							: { row: i - 20, col: 8 };
			expect(cells[i]).toEqual(expected);
		}
	});

	it("places all 28 spaces exactly once on the mobile 6x10 grid", () => {
		const cells = perimeterPositions(6, 10);
		expect(cells).toHaveLength(28);
		expect(new Set(cells.map((c) => `${c.row}:${c.col}`)).size).toBe(28);
		expect(cells[0]).toEqual({ row: 10, col: 6 }); // bottom-right
		expect(cells[5]).toEqual({ row: 10, col: 1 }); // bottom-left corner
		expect(cells[13]).toEqual({ row: 2, col: 1 }); // left edge top
		expect(cells[14]).toEqual({ row: 1, col: 1 }); // top-left corner
		expect(cells[19]).toEqual({ row: 1, col: 6 }); // top-right corner
		expect(cells[27]).toEqual({ row: 9, col: 6 }); // right edge bottom
		// Every cell is on the perimeter, never in the centre void.
		for (const c of cells) {
			expect(c.row === 1 || c.row === 10 || c.col === 1 || c.col === 6).toBe(true);
		}
	});

	it("rejects grids whose perimeter is not 28 cells", () => {
		expect(() => perimeterPositions(8, 7)).toThrow(RangeError);
		expect(() => perimeterPositions(5, 10)).toThrow(RangeError);
	});
});
