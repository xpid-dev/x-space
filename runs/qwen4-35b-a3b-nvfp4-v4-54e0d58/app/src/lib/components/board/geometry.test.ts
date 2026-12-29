import { describe, expect, it } from "vitest";
import { GRID_SIZE, innerEdge, tileGrid, tokenCenter } from "./geometry";

/**
 * Regression tests for the view-layer ring topology (REV-1, M1 round 1).
 *
 * The corner branch of tileGrid() once swapped the two top corners
 * (14 → top-right, 21 → top-left), breaking ring continuity at the corner
 * junctions. These tests pin the documented corner placement and the
 * unbroken clockwise ring so the bug class cannot reappear.
 */

const CORNERS: readonly (readonly [number, number, number])[] = [
	// [index, row, col] — docs/1-overview.md §2: 0 bottom-right, 7 bottom-left,
	// 14 top-left (Black Hole, diagonal opposite of Earth), 21 top-right.
	[0, GRID_SIZE - 1, GRID_SIZE - 1],
	[7, GRID_SIZE - 1, 0],
	[14, 0, 0],
	[21, 0, GRID_SIZE - 1],
];

/** Manhattan distance between two grid positions. */
function manhattan(a: { row: number; col: number }, b: { row: number; col: number }): number {
	return Math.abs(a.row - b.row) + Math.abs(a.col - b.col);
}

describe("tileGrid corner placement", () => {
	it.each(CORNERS)("places corner %i at row %i, col %i", (index, row, col) => {
		expect(tileGrid(index)).toEqual({ row, col });
	});

	it("keeps the Black Hole diagonally opposite Earth", () => {
		const earth = tileGrid(0);
		const blackHole = tileGrid(14);
		expect(blackHole).toEqual({ row: GRID_SIZE - 1 - earth.row, col: GRID_SIZE - 1 - earth.col });
	});
});

describe("tileGrid ring topology", () => {
	it("maps every consecutive pair of spaces to orthogonally adjacent cells", () => {
		// The 28-space ring must read as one continuous clockwise loop: every
		// step i → (i+1) % 28 is exactly one grid cell. REV-1 broke this at the
		// top corners (gaps of 8 and 6 around 13→14, 14→15, 20→21, 21→22).
		for (let i = 0; i < 28; i += 1) {
			const from = tileGrid(i);
			const to = tileGrid((i + 1) % 28);
			expect(manhattan(from, to), `ring step ${i} → ${(i + 1) % 28}`).toBe(1);
		}
	});

	it("places all 28 spaces on distinct cells", () => {
		const seen = new Set<string>();
		for (let i = 0; i < 28; i += 1) {
			const { row, col } = tileGrid(i);
			expect(row).toBeGreaterThanOrEqual(0);
			expect(row).toBeLessThan(GRID_SIZE);
			expect(col).toBeGreaterThanOrEqual(0);
			expect(col).toBeLessThan(GRID_SIZE);
			const key = `${row},${col}`;
			expect(seen.has(key), `duplicate cell for space ${i}`).toBe(false);
			seen.add(key);
		}
		expect(seen.size).toBe(28);
	});

	it("walks the ring clockwise: bottom right→left, left bottom→top, top left→right, right top→bottom", () => {
		// Side 0 (indices 1–6): bottom edge, moving left.
		expect(tileGrid(1)).toEqual({ row: GRID_SIZE - 1, col: GRID_SIZE - 2 });
		expect(tileGrid(6)).toEqual({ row: GRID_SIZE - 1, col: 1 });
		// Side 1 (indices 8–13): left edge, moving up.
		expect(tileGrid(8)).toEqual({ row: GRID_SIZE - 2, col: 0 });
		expect(tileGrid(13)).toEqual({ row: 1, col: 0 });
		// Side 2 (indices 15–20): top edge, moving right.
		expect(tileGrid(15)).toEqual({ row: 0, col: 1 });
		expect(tileGrid(20)).toEqual({ row: 0, col: GRID_SIZE - 2 });
		// Side 3 (indices 22–27): right edge, moving down.
		expect(tileGrid(22)).toEqual({ row: 1, col: GRID_SIZE - 1 });
		expect(tileGrid(27)).toEqual({ row: GRID_SIZE - 2, col: GRID_SIZE - 1 });
	});
});

describe("innerEdge", () => {
	it("reports corner tiles as corner-facing", () => {
		for (const [index] of CORNERS) {
			expect(innerEdge(tileGrid(index)), `space ${index}`).toBe("corner");
		}
	});

	it("reports side tiles facing the board center", () => {
		expect(innerEdge(tileGrid(1))).toBe("top"); // bottom edge → faces up
		expect(innerEdge(tileGrid(8))).toBe("right"); // left edge → faces right
		expect(innerEdge(tileGrid(15))).toBe("bottom"); // top edge → faces down
		expect(innerEdge(tileGrid(22))).toBe("left"); // right edge → faces left
	});
});

describe("tokenCenter", () => {
	it("keeps every token slot inside the board", () => {
		for (let i = 0; i < 28; i += 1) {
			for (let slot = 0; slot < 4; slot += 1) {
				const { left, top } = tokenCenter(i, slot);
				expect(left, `space ${i} slot ${slot} left`).toBeGreaterThanOrEqual(0);
				expect(left, `space ${i} slot ${slot} left`).toBeLessThanOrEqual(100);
				expect(top, `space ${i} slot ${slot} top`).toBeGreaterThanOrEqual(0);
				expect(top, `space ${i} slot ${slot} top`).toBeLessThanOrEqual(100);
			}
		}
	});
});

describe("tokenCenter keeps ship discs clear of tile centers", () => {
	// PROBE-1 (M8 round 1): the runtime probe flagged a tile as "covered" when
	// the pointer-events:none ship disc (painted above tiles, background alpha
	// 0.92) swept across the tile's center point mid-flight. TokenLayer sizes
	// the disc as 0.74 × min(0.42×tileW, 0.27×tileH), so the worst-case radius
	// is 0.74 × 0.27 / 2 ≈ 0.0999 × tileHeight; in board-y percent units (one
	// tile = 100 / GRID_SIZE) that is the constant below. A disc seated in any
	// slot must keep its top edge strictly below the tile's center line — at
	// rest and, because the choreography flight follows the seated positions,
	// in flight too.
	const tileCell = 100 / GRID_SIZE;
	const worstCaseDiscRadiusY = ((0.74 * 0.27) / 2) * tileCell;

	it("seats every slot's disc top below its tile's center line", () => {
		for (let i = 0; i < 28; i += 1) {
			const tileCenterY = tileGrid(i).row * tileCell + tileCell / 2;
			for (let slot = 0; slot < 4; slot += 1) {
				const { top } = tokenCenter(i, slot);
				expect(top - worstCaseDiscRadiusY, `space ${i} slot ${slot} disc top`).toBeGreaterThan(
					tileCenterY,
				);
			}
		}
	});

	it("keeps the two disc rows apart at the worst-case size", () => {
		// Row spacing must exceed the worst-case diameter (0.74 × 0.27 × tile),
		// otherwise two ships sharing a space render on top of each other.
		const rowSpacing = tokenCenter(1, 2).top - tokenCenter(1, 0).top;
		expect(rowSpacing).toBeGreaterThan(0.74 * 0.27 * tileCell);
	});
});
