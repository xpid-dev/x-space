import { describe, expect, it } from "vitest";

import {
	chooseGrid,
	ringCells,
	ringHeadings,
	TOKEN_BAY,
	tileCenterPercent,
	tokenSlotOffset,
} from "./geometry";

describe("chooseGrid", () => {
	it("adapts to the viewport aspect ratio", () => {
		expect(chooseGrid(1440 / 900)).toEqual({ cols: 10, rows: 6 });
		expect(chooseGrid(1)).toEqual({ cols: 8, rows: 8 });
		expect(chooseGrid(390 / 844)).toEqual({ cols: 6, rows: 10 });
	});

	it("always satisfies cols + rows === 16 (28 ring cells)", () => {
		for (const aspect of [0.4, 0.75, 1, 1.5, 2.5]) {
			const { cols, rows } = chooseGrid(aspect);
			expect(cols + rows).toBe(16);
		}
	});
});

describe("ringCells", () => {
	for (const spec of [
		{ cols: 10, rows: 6 },
		{ cols: 8, rows: 8 },
		{ cols: 6, rows: 10 },
	]) {
		it(`produces 28 unique cells for ${spec.cols}×${spec.rows}`, () => {
			const cells = ringCells(spec.cols, spec.rows);
			expect(cells).toHaveLength(28);
			const seen = new Set(cells.map((cell) => `${cell.col},${cell.row}`));
			expect(seen.size).toBe(28);
			for (const cell of cells) {
				expect(cell.col).toBeGreaterThanOrEqual(0);
				expect(cell.col).toBeLessThan(spec.cols);
				expect(cell.row).toBeGreaterThanOrEqual(0);
				expect(cell.row).toBeLessThan(spec.rows);
				// Ring cells live on the perimeter only.
				const onEdge =
					cell.col === 0 ||
					cell.col === spec.cols - 1 ||
					cell.row === 0 ||
					cell.row === spec.rows - 1;
				expect(onEdge).toBe(true);
			}
		});
	}

	it("places Earth at bottom-right and the Black Hole at top-left", () => {
		for (const spec of [
			{ cols: 10, rows: 6 },
			{ cols: 8, rows: 8 },
			{ cols: 6, rows: 10 },
		]) {
			const cells = ringCells(spec.cols, spec.rows);
			expect(cells[0]).toEqual({ col: spec.cols - 1, row: spec.rows - 1 });
			expect(cells[14]).toEqual({ col: 0, row: 0 });
		}
	});

	it("keeps consecutive ring cells adjacent (clockwise walk)", () => {
		const cells = ringCells(8, 8);
		for (let i = 0; i < 28; i += 1) {
			const from = cells[i];
			const to = cells[(i + 1) % 28];
			if (!from || !to) throw new Error("missing cell");
			const manhattan = Math.abs(from.col - to.col) + Math.abs(from.row - to.row);
			expect(manhattan).toBe(1);
		}
	});

	it("rejects grids that cannot hold 28 perimeter cells", () => {
		expect(() => ringCells(8, 7)).toThrow();
	});
});

describe("ringHeadings", () => {
	it("faces the direction of travel (up = 0°)", () => {
		const cells = ringCells(8, 8);
		const headings = ringHeadings(cells);
		expect(headings).toHaveLength(28);
		// Bottom edge travels left → ship faces west (270°).
		expect(headings[0]).toBeCloseTo(270);
		// Left edge travels up → 0°.
		expect(headings[7]).toBeCloseTo(0);
		// Top edge travels right → 90°.
		expect(headings[14]).toBeCloseTo(90);
		// Right edge travels down → 180°.
		expect(headings[21]).toBeCloseTo(180);
	});
});

describe("token slots", () => {
	it("spreads 4 slots inside the docking bay without overlap", () => {
		const offsets = [0, 1, 2, 3].map(tokenSlotOffset);
		for (const { dx, dy } of offsets) {
			// Inside the tile bounds.
			expect(dx).toBeGreaterThan(-0.5);
			expect(dx).toBeLessThan(0.5);
			expect(dy).toBeGreaterThan(-0.5);
			expect(dy).toBeLessThan(0.5);
		}
		// All four slots distinct.
		const keys = new Set(offsets.map((o) => `${o.dx.toFixed(3)},${o.dy.toFixed(3)}`));
		expect(keys.size).toBe(4);
		// Slots sit within the bay rectangle.
		for (const { dx, dy } of offsets) {
			const x = dx + 0.5;
			const y = dy + 0.5;
			expect(x).toBeGreaterThanOrEqual(TOKEN_BAY.cx - TOKEN_BAY.w / 2);
			expect(x).toBeLessThanOrEqual(TOKEN_BAY.cx + TOKEN_BAY.w / 2);
			expect(y).toBeGreaterThanOrEqual(TOKEN_BAY.cy - TOKEN_BAY.h / 2);
			expect(y).toBeLessThanOrEqual(TOKEN_BAY.cy + TOKEN_BAY.h / 2);
		}
	});
});

describe("tileCenterPercent", () => {
	it("maps cells to board-relative percents", () => {
		expect(tileCenterPercent({ col: 0, row: 0 }, { cols: 8, rows: 8 })).toEqual({
			x: 6.25,
			y: 6.25,
		});
		expect(tileCenterPercent({ col: 7, row: 7 }, { cols: 8, rows: 8 })).toEqual({
			x: 93.75,
			y: 93.75,
		});
	});
});
