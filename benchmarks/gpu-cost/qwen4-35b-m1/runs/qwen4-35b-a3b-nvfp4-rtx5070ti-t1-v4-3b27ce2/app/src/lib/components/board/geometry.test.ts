import { describe, expect, it } from "vitest";
import {
	type BoardGeometry,
	cellCenterPercent,
	chooseGeometry,
	isCorner,
	RING_LENGTH,
	ringToCell,
} from "./geometry";

const LANDSCAPE: BoardGeometry = { cols: 10, rows: 6 };
const PORTRAIT: BoardGeometry = { cols: 6, rows: 10 };
const SQUARE: BoardGeometry = { cols: 8, rows: 8 };

function assertPerimeterIsBijective(geometry: BoardGeometry): void {
	const seen = new Set<string>();
	for (let ring = 0; ring < RING_LENGTH; ring += 1) {
		const cell = ringToCell(ring, geometry);
		expect(cell.row).toBeGreaterThanOrEqual(0);
		expect(cell.row).toBeLessThan(geometry.rows);
		expect(cell.col).toBeGreaterThanOrEqual(0);
		expect(cell.col).toBeLessThan(geometry.cols);
		// Every perimeter cell holds exactly one tile (no interior cells used).
		const onPerimeter =
			cell.row === 0 ||
			cell.row === geometry.rows - 1 ||
			cell.col === 0 ||
			cell.col === geometry.cols - 1;
		expect(onPerimeter, `ring ${ring} off perimeter`).toBe(true);
		const key = `${cell.row}:${cell.col}`;
		expect(seen.has(key), `duplicate cell for ring ${ring}`).toBe(false);
		seen.add(key);
	}
	expect(seen.size).toBe(RING_LENGTH);
}

describe("chooseGeometry", () => {
	it("gives landscape desktops a wide 10×6 ring", () => {
		expect(chooseGeometry(1440, 900)).toEqual(LANDSCAPE);
	});

	it("gives phone and tablet portraits a tall 6×10 ring", () => {
		expect(chooseGeometry(390, 844)).toEqual(PORTRAIT);
		expect(chooseGeometry(768, 1024)).toEqual(PORTRAIT);
	});

	it("uses the 8×8 reference topology for near-square windows", () => {
		expect(chooseGeometry(1000, 1000)).toEqual(SQUARE);
		expect(chooseGeometry(1200, 1000)).toEqual(SQUARE);
	});

	it("breaks aspect ties deterministically at the thresholds", () => {
		// aspect >= 1.3 → landscape; the boundary itself is landscape.
		expect(chooseGeometry(1300, 1000)).toEqual(LANDSCAPE);
		expect(chooseGeometry(1299, 1000)).toEqual(SQUARE);
		// aspect <= 0.77 → portrait; the boundary itself is portrait.
		expect(chooseGeometry(770, 1000)).toEqual(PORTRAIT);
		expect(chooseGeometry(771, 1000)).toEqual(SQUARE);
	});

	it("keeps cols + rows = 16 so the perimeter holds 28 cells", () => {
		for (const geometry of [LANDSCAPE, PORTRAIT, SQUARE]) {
			expect(geometry.cols + geometry.rows).toBe(16);
			expect(2 * geometry.cols + 2 * geometry.rows - 4).toBe(RING_LENGTH);
		}
	});
});

describe("ringToCell", () => {
	it("maps every ring index to a unique perimeter cell in all topologies", () => {
		assertPerimeterIsBijective(LANDSCAPE);
		assertPerimeterIsBijective(PORTRAIT);
		assertPerimeterIsBijective(SQUARE);
	});

	it("lands the rule corners on the grid corners of the square topology", () => {
		expect(ringToCell(0, SQUARE)).toEqual({ row: 7, col: 7 }); // bottom-right (Earth)
		expect(ringToCell(7, SQUARE)).toEqual({ row: 7, col: 0 }); // bottom-left (Wormhole Alpha)
		expect(ringToCell(14, SQUARE)).toEqual({ row: 0, col: 0 }); // top-left (Black Hole)
		expect(ringToCell(21, SQUARE)).toEqual({ row: 0, col: 7 }); // top-right (Wormhole Beta)
	});

	it("walks the ring clockwise in ring order for adaptive topologies", () => {
		// Landscape: Earth at bottom-right; the ring runs left along the bottom.
		expect(ringToCell(0, LANDSCAPE)).toEqual({ row: 5, col: 9 });
		expect(ringToCell(1, LANDSCAPE)).toEqual({ row: 5, col: 8 });
		// The ring still reaches the top-left corner at index 14.
		expect(ringToCell(14, LANDSCAPE)).toEqual({ row: 0, col: 0 });
		// Portrait: Earth at bottom-right, running left along the 6-wide bottom.
		expect(ringToCell(0, PORTRAIT)).toEqual({ row: 9, col: 5 });
		expect(ringToCell(5, PORTRAIT)).toEqual({ row: 9, col: 0 });
		expect(ringToCell(14, PORTRAIT)).toEqual({ row: 0, col: 0 });
	});

	it("wraps negative and oversized ring indices", () => {
		expect(ringToCell(28, SQUARE)).toEqual(ringToCell(0, SQUARE));
		expect(ringToCell(-1, SQUARE)).toEqual(ringToCell(27, SQUARE));
	});

	it("identifies the four rule corners", () => {
		expect([0, 7, 14, 21].every(isCorner)).toBe(true);
		expect(isCorner(3)).toBe(false);
		expect(isCorner(27)).toBe(false);
	});
});

describe("cellCenterPercent", () => {
	it("centers cells inside the 0–100 percent box", () => {
		for (const geometry of [LANDSCAPE, PORTRAIT, SQUARE]) {
			for (let ring = 0; ring < RING_LENGTH; ring += 1) {
				const center = cellCenterPercent(geometry, ringToCell(ring, geometry));
				expect(center.left).toBeGreaterThan(0);
				expect(center.left).toBeLessThan(100);
				expect(center.top).toBeGreaterThan(0);
				expect(center.top).toBeLessThan(100);
			}
		}
	});
});
