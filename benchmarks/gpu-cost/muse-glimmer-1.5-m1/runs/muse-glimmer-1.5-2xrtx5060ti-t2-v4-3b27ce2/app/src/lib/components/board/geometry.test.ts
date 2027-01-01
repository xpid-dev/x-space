import { describe, expect, it } from "vitest";
import { cellFor } from "./geometry";

const GEOMETRIES: Array<[number, number]> = [
	[10, 6],
	[8, 8],
	[6, 10],
];

describe("cellFor", () => {
	for (const [cols, rows] of GEOMETRIES) {
		it(`${cols}x${rows}: 28 distinct in-bounds perimeter cells, consecutive indices adjacent`, () => {
			const cells = Array.from({ length: 28 }, (_, i) => cellFor(i, cols, rows));
			expect(new Set(cells.map((c) => `${c.col},${c.row}`)).size).toBe(28);
			for (const { col, row } of cells) {
				expect(col).toBeGreaterThanOrEqual(0);
				expect(col).toBeLessThan(cols);
				expect(row).toBeGreaterThanOrEqual(0);
				expect(row).toBeLessThan(rows);
				expect(col === 0 || col === cols - 1 || row === 0 || row === rows - 1).toBe(true);
			}
			for (let i = 0; i < 28; i++) {
				const a = cells[i] as { col: number; row: number };
				const b = cells[(i + 1) % 28] as { col: number; row: number };
				expect(Math.abs(a.col - b.col) + Math.abs(a.row - b.row)).toBe(1);
			}
		});

		it(`${cols}x${rows}: 0 is bottom-right and 14 is top-left`, () => {
			expect(cellFor(0, cols, rows)).toEqual({ col: cols - 1, row: rows - 1 });
			expect(cellFor(14, cols, rows)).toEqual({ col: 0, row: 0 });
			// 27 sits on the right column just above Earth — never on Earth itself.
			expect(cellFor(27, cols, rows)).toEqual({ col: cols - 1, row: rows - 2 });
		});
	}

	it("8x8: 7 and 21 are the remaining grid corners", () => {
		expect(cellFor(7, 8, 8)).toEqual({ col: 0, row: 7 });
		expect(cellFor(21, 8, 8)).toEqual({ col: 7, row: 0 });
	});

	it("non-square layouts put 7 and 21 mid-edge, not on duplicate corners", () => {
		expect(cellFor(7, 10, 6)).toEqual({ col: 2, row: 5 });
		expect(cellFor(21, 10, 6)).toEqual({ col: 7, row: 0 });
		expect(cellFor(7, 6, 10)).toEqual({ col: 0, row: 7 });
		expect(cellFor(21, 6, 10)).toEqual({ col: 5, row: 2 });
	});
});
