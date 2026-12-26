import { describe, expect, it } from "vitest";
import type { RollResult } from "$lib/engine/types";
import { appendTrail, FX_DURATION_MS, fxFromResult, TRAIL_MAX } from "./fx";

function result(overrides: Partial<RollResult> = {}): RollResult {
	return {
		playerId: 0,
		dice: [3, 2],
		from: 0,
		path: [1, 2, 3, 4, 5],
		passedEarth: false,
		earthPayout: 0,
		trapped: false,
		escaped: false,
		finalPosition: 5,
		landing: { kind: "buy", spaceIndex: 5, price: 100 },
		...overrides,
	};
}

describe("fxFromResult", () => {
	it("produces no effects for an ordinary landing", () => {
		expect(fxFromResult(result(), 1)).toEqual({ warp: null, flyby: null });
	});

	it("flashes both warp endpoints", () => {
		const { warp, flyby } = fxFromResult(
			result({ warpedFrom: 7, warpedTo: 21, finalPosition: 21 }),
			4,
		);
		expect(warp).toEqual({ from: 7, to: 21, seq: 4 });
		expect(flyby).toBeNull();
	});

	it("shows the actual payout: +200 for a wrap-around, +400 for a Beta warp", () => {
		expect(fxFromResult(result({ earthPayout: 200 }), 2).flyby).toEqual({ amount: 200, seq: 2 });
		expect(
			fxFromResult(result({ warpedFrom: 21, warpedTo: 7, earthPayout: 400 }), 3).flyby,
		).toEqual({ amount: 400, seq: 3 });
	});

	it("stays up long enough to be seen but never blocks play", () => {
		expect(FX_DURATION_MS).toBeGreaterThanOrEqual(1200);
		expect(FX_DURATION_MS).toBeLessThanOrEqual(2500);
	});
});

describe("appendTrail", () => {
	it("accumulates stepped tiles per player without mutating the input", () => {
		const empty: Record<number, number[]> = {};
		const after = appendTrail(empty, 0, 1);
		expect(after).toEqual({ 0: [1] });
		expect(empty).toEqual({});
		expect(appendTrail(after, 1, 3)).toEqual({ 0: [1], 1: [3] });
	});

	it("drops consecutive duplicates and caps to the most recent tiles", () => {
		let trail: Record<number, number[]> = {};
		for (const space of [1, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
			trail = appendTrail(trail, 0, space);
		}
		expect(trail[0]).toHaveLength(TRAIL_MAX);
		expect(trail[0]).toEqual([3, 4, 5, 6, 7, 8, 9, 10]);
	});
});
