import { describe, expect, it } from "vitest";
import type { MoveRecord } from "$lib/engine/types";
import { MAX_TURN_MS, planFor } from "./choreography";
import { ringLayout } from "./ringLayout";

function record(overrides: Partial<MoveRecord> = {}): MoveRecord {
	return {
		playerId: 0,
		dice: [6, 6],
		path: Array(12)
			.fill(0)
			.map((_, i) => i + 1),
		from: 0,
		to: 12,
		earthGrant: false,
		warp: null,
		trapped: false,
		escaped: false,
		autoPaid: false,
		...overrides,
	};
}

describe("ringLayout", () => {
	it.each([
		[1440, 900],
		[768, 1024],
		[390, 844],
		[1920, 1080],
		[800, 600],
	])("produces a 28-cell ring for %ix%i", (width, height) => {
		const layout = ringLayout(width, height);
		expect(layout.cols + layout.rows).toBe(16);
		expect(layout.positions).toHaveLength(28);
		const keys = layout.positions.map((p) => `${p.row},${p.col}`);
		expect(new Set(keys).size).toBe(28);
		for (const cell of layout.positions) {
			expect(cell.row).toBeGreaterThanOrEqual(1);
			expect(cell.row).toBeLessThanOrEqual(layout.rows);
			expect(cell.col).toBeGreaterThanOrEqual(1);
			expect(cell.col).toBeLessThanOrEqual(layout.cols);
		}
	});

	it("places all four corners at ring indices 0, 7, 14 and 21 at every viewport", () => {
		const viewports: [number, number][] = [
			[1440, 900],
			[768, 1024],
			[390, 844],
			[1920, 1080],
			[800, 600],
		];
		for (const [width, height] of viewports) {
			const { cols, rows, positions } = ringLayout(width, height);
			// Corners are 7 steps apart, so a rectangular perimeter can only
			// put them on grid corners at 8x8 — assert the invariant directly
			// instead of deriving "corners" from cols/rows.
			expect(cols).toBe(8);
			expect(rows).toBe(8);
			expect(positions[0]).toEqual({ row: 8, col: 8 });
			expect(positions[7]).toEqual({ row: 8, col: 1 });
			expect(positions[14]).toEqual({ row: 1, col: 1 });
			expect(positions[21]).toEqual({ row: 1, col: 8 });
		}
	});

	it("traverses clockwise: bottom row right→left then left column upward", () => {
		const layout = ringLayout(1440, 900);
		expect(layout.positions[1]).toEqual({ row: 8, col: 7 });
		expect(layout.positions[7]).toEqual({ row: 8, col: 1 });
		expect(layout.positions[8]).toEqual({ row: 7, col: 1 });
		expect(layout.positions[13]).toEqual({ row: 2, col: 1 });
		expect(layout.positions[15]).toEqual({ row: 1, col: 2 });
		expect(layout.positions[22]).toEqual({ row: 2, col: 8 });
		// Adjacent ring indices are grid-adjacent (Manhattan distance 1).
		for (let i = 1; i < 28; i += 1) {
			const prev = layout.positions[i - 1];
			const curr = layout.positions[i];
			expect(prev).toBeDefined();
			expect(curr).toBeDefined();
			expect(
				Math.abs((curr?.row ?? 0) - (prev?.row ?? 0)) +
					Math.abs((curr?.col ?? 0) - (prev?.col ?? 0)),
			).toBe(1);
		}
	});
});

describe("choreography budget", () => {
	it("keeps a standard 12-hop roll within the 3.2s ceiling", () => {
		expect(planFor(record()).totalMs).toBeLessThanOrEqual(MAX_TURN_MS);
	});
	it("keeps a 12-hop warp within the ceiling", () => {
		const plan = planFor(
			record({
				warp: "beta",
				path: Array(13)
					.fill(0)
					.map((_, i) => i + 1),
			}),
		);
		expect(plan.totalMs).toBeLessThanOrEqual(MAX_TURN_MS);
	});
	it("keeps a Black Hole capture within the ceiling", () => {
		const plan = planFor(
			record({ trapped: true, path: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].slice(0, 12) }),
		);
		expect(plan.totalMs).toBeLessThanOrEqual(MAX_TURN_MS);
	});
});
