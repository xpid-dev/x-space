import { describe, expect, it } from "vitest";
import { createDiceQueue } from "./dice";

describe("createDiceQueue", () => {
	it("serves the ?dice= queue in order, then falls back to valid faces", () => {
		const roll = createDiceQueue("?dice=1,1;6,6");
		expect(roll()).toEqual([1, 1]);
		expect(roll()).toEqual([6, 6]);
		for (let i = 0; i < 12; i++) {
			const [a, b] = roll();
			expect(a).toBeGreaterThanOrEqual(1);
			expect(a).toBeLessThanOrEqual(6);
			expect(b).toBeGreaterThanOrEqual(1);
			expect(b).toBeLessThanOrEqual(6);
		}
	});

	it("ignores malformed queue entries", () => {
		const roll = createDiceQueue("?dice=0,7;2,3");
		expect(roll()).toEqual([2, 3]);
	});
});
