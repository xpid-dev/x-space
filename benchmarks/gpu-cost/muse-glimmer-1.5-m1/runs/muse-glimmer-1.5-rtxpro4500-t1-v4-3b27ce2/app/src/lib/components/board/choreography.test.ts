import { describe, expect, it } from "vitest";
import { diceOrientation, facePips, flightBudgetMs, splitFlight } from "./choreography";

describe("diceOrientation", () => {
	it("brings every face to the front with opposites summing to 7", () => {
		expect(diceOrientation(1)).toEqual({ rotateX: 0, rotateY: 0 });
		expect(diceOrientation(6)).toEqual({ rotateX: 0, rotateY: 180 });
		expect(diceOrientation(2)).toEqual({ rotateX: 0, rotateY: -90 });
		expect(diceOrientation(5)).toEqual({ rotateX: 0, rotateY: 90 });
		expect(diceOrientation(3)).toEqual({ rotateX: -90, rotateY: 0 });
		expect(diceOrientation(4)).toEqual({ rotateX: 90, rotateY: 0 });
		expect(() => diceOrientation(0)).toThrow(RangeError);
	});
});

describe("facePips", () => {
	it("places exactly `value` pips for each face", () => {
		for (let v = 1; v <= 6; v++) {
			const pips = facePips(v);
			expect(pips).toHaveLength(9);
			expect(pips.filter(Boolean)).toHaveLength(v);
		}
	});
});

describe("splitFlight", () => {
	it("keeps all entries as steps when there is no warp", () => {
		expect(splitFlight([1, 2, 3], null)).toEqual({ steps: [1, 2, 3], warp: null });
	});
	it("extracts the trailing entry as the warp jump", () => {
		expect(splitFlight([6, 7, 21], 7)).toEqual({
			steps: [6, 7],
			warp: { from: 7, to: 21 },
		});
	});
	it("handles an empty path", () => {
		expect(splitFlight([], 7)).toEqual({ steps: [], warp: null });
	});
});

describe("flightBudgetMs", () => {
	it("stays within the 3.2s worst-case ceiling for a 12-tile roll", () => {
		expect(flightBudgetMs(12, false)).toBeLessThanOrEqual(3200);
		expect(flightBudgetMs(12, true)).toBeLessThanOrEqual(3200);
	});
});
