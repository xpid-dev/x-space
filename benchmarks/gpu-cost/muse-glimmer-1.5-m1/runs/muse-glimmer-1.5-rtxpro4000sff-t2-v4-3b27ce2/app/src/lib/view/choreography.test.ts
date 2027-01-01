import { describe, expect, it } from "vitest";
import { gridPlacement, parseDiceQueue, stepDurationMs, TURN_CEILING_MS } from "./choreography.js";

describe("parseDiceQueue", () => {
	it("parses face pairs in order", () => {
		expect(parseDiceQueue("?dice=4,4,1,2")).toEqual([
			[4, 4],
			[1, 2],
		]);
	});
	it("drops invalid faces and a trailing unpaired face", () => {
		expect(parseDiceQueue("?dice=7,4,0,3,5")).toEqual([[4, 3]]);
		expect(parseDiceQueue("?dice=abc,2")).toEqual([]);
		expect(parseDiceQueue("")).toEqual([]);
	});
});

describe("stepDurationMs", () => {
	it("keeps a 12-tile roll with warp fx within the ceiling", () => {
		const total = 650 + 180 + stepDurationMs(12, true) * 12 + 450;
		expect(total).toBeLessThanOrEqual(TURN_CEILING_MS);
		expect(stepDurationMs(12, true)).toBeGreaterThanOrEqual(160);
	});
	it("uses up to 200ms for short hops", () => {
		expect(stepDurationMs(2, false)).toBe(200);
		expect(stepDurationMs(0, false)).toBe(0);
	});
});

describe("gridPlacement", () => {
	it("places corners and sides on the 8x8 perimeter", () => {
		expect(gridPlacement(0)).toEqual({ row: 8, col: 8 });
		expect(gridPlacement(6)).toEqual({ row: 8, col: 2 });
		expect(gridPlacement(7)).toEqual({ row: 8, col: 1 });
		expect(gridPlacement(13)).toEqual({ row: 2, col: 1 });
		expect(gridPlacement(14)).toEqual({ row: 1, col: 1 });
		expect(gridPlacement(20)).toEqual({ row: 1, col: 8 - 1 });
		expect(gridPlacement(21)).toEqual({ row: 1, col: 8 });
		expect(gridPlacement(27)).toEqual({ row: 8 - 1, col: 8 });
	});
});
