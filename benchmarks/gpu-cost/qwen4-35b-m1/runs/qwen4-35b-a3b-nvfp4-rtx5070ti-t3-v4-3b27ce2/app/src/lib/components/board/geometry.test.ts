import { describe, expect, it } from "vitest";
import { computeGeometry, GRID_GAP, GRID_PAD, GRID_SIZE, RING_SIZE, ringToGrid } from "./geometry";

describe("ring → grid topology", () => {
	it("pins the four corners at their canonical physical positions", () => {
		expect(ringToGrid(0)).toEqual({ row: 7, col: 7 }); // Earth, bottom-right
		expect(ringToGrid(7)).toEqual({ row: 7, col: 0 }); // Wormhole Alpha, bottom-left
		expect(ringToGrid(14)).toEqual({ row: 0, col: 0 }); // Black Hole, top-left
		expect(ringToGrid(21)).toEqual({ row: 0, col: 7 }); // Wormhole Beta, top-right
	});

	it("maps all 28 ring indices onto unique perimeter cells (clockwise)", () => {
		const seen = new Set<string>();
		for (let index = 0; index < RING_SIZE; index += 1) {
			const { row, col } = ringToGrid(index);
			const key = `${row}:${col}`;
			expect(seen.has(key)).toBe(false);
			seen.add(key);
			// Perimeter only: no interior cells may be occupied.
			const onEdge = row === 0 || row === GRID_SIZE - 1 || col === 0 || col === GRID_SIZE - 1;
			expect(onEdge).toBe(true);
		}
		expect(seen.size).toBe(28);
	});

	it("travels clockwise: bottom edge right→left, then up, right, down", () => {
		expect(ringToGrid(1)).toEqual({ row: 7, col: 6 });
		expect(ringToGrid(8)).toEqual({ row: 6, col: 0 });
		expect(ringToGrid(15)).toEqual({ row: 0, col: 1 });
		expect(ringToGrid(22)).toEqual({ row: 1, col: 7 });
		expect(ringToGrid(27)).toEqual({ row: 6, col: 7 });
	});

	it("wraps negative and oversized indices", () => {
		expect(ringToGrid(-1)).toEqual(ringToGrid(27));
		expect(ringToGrid(28)).toEqual(ringToGrid(0));
		expect(ringToGrid(56)).toEqual(ringToGrid(0));
	});
});

describe("adaptive cell geometry", () => {
	it("stretches cells to fill any viewport aspect", () => {
		const wide = computeGeometry(1440, 900);
		// Tracks + gaps + padding must tile the board box exactly.
		expect(wide.cellW * GRID_SIZE + (GRID_SIZE - 1) * GRID_GAP + 2 * GRID_PAD).toBeCloseTo(1440);
		expect(wide.cellH * GRID_SIZE + (GRID_SIZE - 1) * GRID_GAP + 2 * GRID_PAD).toBeCloseTo(900);
		expect(wide.compact).toBe(false);

		const tall = computeGeometry(390, 620);
		expect(tall.compact).toBe(true);
		expect(tall.cellW * GRID_SIZE + 9).toBeCloseTo(390);
		expect(tall.cellH * GRID_SIZE + 9).toBeCloseTo(620);
	});

	it("aligns cell rects with the ring topology", () => {
		const geo = computeGeometry(800, 600);
		const earth = geo.cellRect(0);
		expect(earth.x).toBeCloseTo(GRID_PAD + 7 * (geo.cellW + GRID_GAP));
		expect(earth.y).toBeCloseTo(GRID_PAD + 7 * (geo.cellH + GRID_GAP));
		const center = geo.cellCenter(14);
		expect(center.x).toBeCloseTo(GRID_PAD + geo.cellW / 2);
		expect(center.y).toBeCloseTo(GRID_PAD + geo.cellH / 2);
		// Last column / last row must end flush against the inner padding edge.
		const beta = geo.cellRect(21);
		expect(beta.x + beta.w + GRID_PAD).toBeCloseTo(800);
		expect(earth.y + earth.h + GRID_PAD).toBeCloseTo(600);
	});

	it("keeps the four dock slots non-overlapping inside every cell", () => {
		const viewports: Array<[number, number]> = [
			[390, 620],
			[768, 640],
			[800, 600],
			[1440, 900],
		];
		for (const [width, height] of viewports) {
			const geo = computeGeometry(width, height);
			for (let index = 0; index < RING_SIZE; index += 1) {
				const centers = [0, 1, 2, 3].map((slot) => geo.dockCenter(index, slot));
				for (let a = 0; a < centers.length; a += 1) {
					for (let b = a + 1; b < centers.length; b += 1) {
						const ca = centers[a];
						const cb = centers[b];
						if (!ca || !cb) continue;
						const dx = Math.abs(ca.x - cb.x);
						const dy = Math.abs(ca.y - cb.y);
						// Slot centers must be at least one token diameter apart.
						expect(Math.max(dx, dy)).toBeGreaterThanOrEqual(geo.tokenSize);
					}
				}
			}
		}
	});

	it("clamps token size to a readable band", () => {
		const tiny = computeGeometry(320, 400);
		const huge = computeGeometry(2400, 1400);
		expect(tiny.tokenSize).toBeGreaterThanOrEqual(10);
		expect(huge.tokenSize).toBeLessThanOrEqual(24);
	});
});
