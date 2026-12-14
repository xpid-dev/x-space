import { describe, expect, it } from "vitest";
import { computeMoveTiming, warpEndpoints } from "./motion";

const baseMove = {
	from: 0,
	to: 4,
	path: [1, 2, 3, 4],
	warp: null,
} as const;

describe("movement timing", () => {
	it("keeps the baseline Classic HUD timing for ordinary rolls", () => {
		const timing = computeMoveTiming(baseMove, false);
		expect(timing.weights).toEqual([1, 1, 1, 1]);
		expect(timing.totalWeight).toBe(4);
		expect(timing.duration).toBe(288);
		expect(timing.warpStepIndex).toBeNull();
	});

	it("stages Enhanced Visuals slightly slower with a heavier warp beat", () => {
		const classic = computeMoveTiming(baseMove, false);
		const enhanced = computeMoveTiming(baseMove, true);
		expect(enhanced.duration).toBeGreaterThan(classic.duration);
		expect(enhanced.weights.reduce((sum, weight) => sum + weight, 0)).toBe(4);
	});

	it("identifies the Wormhole Alpha to Beta jump in the path", () => {
		const move = {
			from: 3,
			to: 21,
			path: [4, 5, 6, 7, 21],
			warp: "alpha",
		} as const;
		const timing = computeMoveTiming(move, false);
		expect(timing.warpFrom).toBe(7);
		expect(timing.warpTo).toBe(21);
		expect(timing.warpStepIndex).toBe(4);
		expect(timing.weights[4]).toBeCloseTo(2.8);
		expect(timing.weights[0]).toBe(1);
		const enhanced = computeMoveTiming(move, true);
		expect(enhanced.weights[4]).toBeCloseTo(3.2);
	});

	it("identifies the Wormhole Beta to Alpha jump and its endpoints", () => {
		const move = {
			from: 17,
			to: 7,
			path: [18, 19, 20, 21, 7],
			warp: "beta",
		} as const;
		const timing = computeMoveTiming(move, true);
		expect(timing.warpStepIndex).toBe(4);
		expect(warpEndpoints(move)).toEqual({ from: 21, to: 7 });
		expect(warpEndpoints({ warp: null })).toEqual({ from: null, to: null });
	});

	it("preserves the baseline minimum duration for an empty path", () => {
		const timing = computeMoveTiming({ from: 14, to: 14, path: [], warp: null }, false);
		expect(timing.weights).toEqual([]);
		expect(timing.totalWeight).toBe(0);
		expect(timing.duration).toBe(220);
	});
});
