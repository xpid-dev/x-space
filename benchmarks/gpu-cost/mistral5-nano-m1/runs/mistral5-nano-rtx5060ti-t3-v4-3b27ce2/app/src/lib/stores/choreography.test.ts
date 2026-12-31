import { describe, expect, it } from "vitest";
import type { MoveRecord } from "$lib/engine/types";
import { MOTION_TIMING, specialDurationMs, warpFlightPath, worstCaseRollMs } from "./choreography";

const warpMove: MoveRecord = {
	playerId: 0,
	dice: [6, 6],
	total: 12,
	path: [24, 25, 26, 27, 0, 1, 2, 3, 4, 5, 6, 7],
	finalPosition: 21,
	warp: {
		from: 7,
		to: 21,
		path: [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21],
	},
	earthGrants: 1,
	captured: false,
	blackHoleFailed: false,
	fuelSpent: 0,
};

describe("view choreography policy", () => {
	it("keeps ordinary rolls within budget without compressing special set-pieces", () => {
		expect(worstCaseRollMs(12, false)).toBeLessThanOrEqual(3200);
		expect(specialDurationMs("warp")).toBeGreaterThanOrEqual(750);
		expect(specialDurationMs("warp")).toBeLessThanOrEqual(950);
		expect(specialDurationMs("capture")).toBeGreaterThanOrEqual(700);
		expect(specialDurationMs("capture")).toBeLessThanOrEqual(900);
		for (const pathLength of [2, 12]) {
			expect(worstCaseRollMs(pathLength, true) - worstCaseRollMs(pathLength, false)).toBe(
				specialDurationMs("warp"),
			);
		}
	});

	it("uses the entry and every recorded warp waypoint", () => {
		expect(warpFlightPath(warpMove)).toEqual([
			7,
			...Array.from({ length: 14 }, (_, index) => index + 8),
		]);
		expect(warpFlightPath(warpMove).at(-1)).toBe(21);
		expect(MOTION_TIMING.hop).toBeGreaterThanOrEqual(160);
		expect(MOTION_TIMING.earth).toBeGreaterThanOrEqual(600);
		expect(MOTION_TIMING.earth).toBeLessThanOrEqual(750);
	});
});
