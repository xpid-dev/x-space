import { describe, expect, it } from "vitest";
import { BOARD_SIZE } from "$lib/engine/types";
import { landingEffects, stepPath } from "./motion";

describe("stepPath — clockwise ring reconstruction", () => {
	it("walks a simple forward move inclusively", () => {
		expect(stepPath(2, 5)).toEqual([2, 3, 4, 5]);
	});

	it("wraps across the Earth corner (26 → 2)", () => {
		expect(stepPath(26, 2)).toEqual([26, 27, 0, 1, 2]);
	});

	it("handles a full lap (0 → 0 is a single resting point, not a lap)", () => {
		expect(stepPath(0, 0)).toEqual([0]);
	});

	it("steps a roll through the Black Hole corner without stopping there", () => {
		const path = stepPath(12, 16);
		expect(path).toEqual([12, 13, 14, 15, 16]);
	});

	it("never yields an out-of-range index and never exceeds one lap", () => {
		for (let from = 0; from < BOARD_SIZE; from++) {
			for (let to = 0; to < BOARD_SIZE; to++) {
				const path = stepPath(from, to);
				expect(path.length).toBeLessThanOrEqual(BOARD_SIZE);
				for (const index of path) {
					expect(index).toBeGreaterThanOrEqual(0);
					expect(index).toBeLessThan(BOARD_SIZE);
				}
				// Consecutive entries are always one clockwise step apart.
				let cursor = from;
				for (const index of path) {
					expect(index).toBe(cursor);
					cursor = (cursor + 1) % BOARD_SIZE;
				}
			}
		}
	});

	it("normalizes out-of-range inputs defensively", () => {
		expect(stepPath(30, 3)).toEqual([2, 3]); // 30 ≡ 2
		expect(stepPath(-1, 1)).toEqual([27, 0, 1]);
	});
});

describe("landingEffects — warp / vortex / flyby staging", () => {
	it("a plain forward move triggers no effect", () => {
		expect(landingEffects({ from: 0, to: 5, warped: false, grant: 0 }, false)).toEqual([]);
	});

	it("a real wormhole warp triggers the hyperspace streak", () => {
		expect(landingEffects({ from: 7, to: 21, warped: true, grant: 0 }, false)).toEqual(["warp"]);
		expect(landingEffects({ from: 21, to: 7, warped: true, grant: 200 }, false)).toEqual([
			"warp",
			"flyby",
		]);
	});

	it("a trapped ship that fails to move is NOT a warp (false-positive guard)", () => {
		// Trapped at 14, rolls, holds position: warped reads true but nothing moved.
		expect(landingEffects({ from: 14, to: 14, warped: true, grant: 0 }, true)).toEqual(["vortex"]);
	});

	it("the vortex fires only when trapped on the Black Hole", () => {
		expect(landingEffects({ from: 10, to: 14, warped: false, grant: 0 }, true)).toEqual(["vortex"]);
		// Thruster escape: lands on 14 but is not trapped → no vortex.
		expect(landingEffects({ from: 10, to: 14, warped: false, grant: 0 }, false)).toEqual([]);
		// Landing anywhere else while trapped → no vortex.
		expect(landingEffects({ from: 14, to: 16, warped: false, grant: 0 }, true)).toEqual([]);
	});

	it("the flyby badge fires on any Earth grant and stages after the warp", () => {
		expect(landingEffects({ from: 26, to: 2, warped: false, grant: 200 }, false)).toEqual([
			"flyby",
		]);
		// Wormhole Beta flyby: grant 400, warp staged first, badge second.
		expect(landingEffects({ from: 15, to: 7, warped: true, grant: 400 }, false)).toEqual([
			"warp",
			"flyby",
		]);
	});

	it("warp + vortex + flyby can co-fire in stage order", () => {
		// Hypothetical: warped onto the Black Hole while trapped and granted.
		expect(landingEffects({ from: 7, to: 14, warped: true, grant: 200 }, true)).toEqual([
			"warp",
			"vortex",
			"flyby",
		]);
	});
});
