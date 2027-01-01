import { describe, expect, it } from "vitest";
import {
	ARRIVAL_MS,
	CAPTURE_FX_MS,
	DICE_SETTLE_MS,
	DICE_TUMBLE_MS,
	dieTransform,
	MAX_TURN_MS,
	parseDiceQueue,
	STEP_MS,
	stepDurationMs,
	WARP_FX_MS,
	worstCaseTurnMs,
} from "./choreography";

describe("choreography budget", () => {
	it("keeps the worst case (12 steps into a warp/capture) within 3.2s", () => {
		// Regression: warp/capture FX used to run sequentially before the
		// arrival beat (700+180+12*175+420+200 = 3600ms). FX now overlaps
		// arrival and long FX turns shrink the step duration.
		expect(worstCaseTurnMs()).toBeLessThanOrEqual(MAX_TURN_MS);
		expect(worstCaseTurnMs()).toBe(
			DICE_TUMBLE_MS +
				DICE_SETTLE_MS +
				12 * stepDurationMs(12, true) +
				Math.max(WARP_FX_MS, CAPTURE_FX_MS, ARRIVAL_MS),
		);
	});

	it("keeps every step in the readable 160–220ms band", () => {
		for (let steps = 1; steps <= 12; steps++) {
			for (const fx of [false, true]) {
				const ms = stepDurationMs(steps, fx);
				expect(ms).toBeGreaterThanOrEqual(160);
				expect(ms).toBeLessThanOrEqual(220);
			}
		}
		expect(stepDurationMs(2)).toBe(STEP_MS);
		expect(stepDurationMs(12, true)).toBeLessThan(STEP_MS);
	});

	it("keeps a non-FX 12-step turn within the ceiling too", () => {
		expect(
			DICE_TUMBLE_MS + DICE_SETTLE_MS + 12 * stepDurationMs(12) + ARRIVAL_MS,
		).toBeLessThanOrEqual(MAX_TURN_MS);
	});
});

describe("dieTransform", () => {
	it("returns no inline transform while rolling (tumble animation owns it)", () => {
		expect(dieTransform(true, 6)).toBe("");
	});

	it("settles on a distinct face orientation for every value 1–6", () => {
		const settled = [1, 2, 3, 4, 5, 6].map((v) => dieTransform(false, v));
		expect(new Set(settled).size).toBe(6);
		expect(dieTransform(false, 1)).toBe("rotateX(0deg) rotateY(0deg)");
		expect(dieTransform(false, 6)).toBe("rotateX(0deg) rotateY(180deg)");
		// Regression: reduced motion used to force '' here, so every settled
		// die showed face 1 regardless of the roll.
		expect(dieTransform(false, 5)).toContain("rotateY(90deg)");
	});

	it("falls back to face 1 for out-of-range values", () => {
		expect(dieTransform(false, 0)).toBe(dieTransform(false, 1));
		expect(dieTransform(false, 7)).toBe(dieTransform(false, 1));
	});
});

describe("parseDiceQueue", () => {
	it("parses pairs, drops invalid and odd trailing values", () => {
		expect(parseDiceQueue("?dice=6,6,1,1")).toEqual([
			[6, 6],
			[1, 1],
		]);
		expect(parseDiceQueue("?dice=6,0")).toEqual([]); // only one valid value left
		expect(parseDiceQueue("?dice=6,0,3")).toEqual([[6, 3]]); // invalid filtered, then paired
		expect(parseDiceQueue("?dice=6,6,1")).toEqual([[6, 6]]);
		expect(parseDiceQueue("")).toEqual([]);
	});
});
