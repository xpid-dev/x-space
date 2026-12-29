import { describe, expect, it } from "vitest";
import { DICE_COUNT, DICE_SIDES } from "$lib/engine/rules";
import { parseDiceQueue, randomDice } from "./game.svelte";

describe("dice controller rules", () => {
	it("generates the canonical number of dice within the canonical sides", () => {
		const lowest = randomDice(() => 0);
		const highest = randomDice(() => 1 - Number.EPSILON);

		expect(lowest).toHaveLength(DICE_COUNT);
		expect(highest).toHaveLength(DICE_COUNT);
		expect(lowest.every((die) => die === 1)).toBe(true);
		expect(highest.every((die) => die === DICE_SIDES)).toBe(true);
	});

	it("parses flat deterministic queues using the canonical dice width", () => {
		const values = Array.from({ length: DICE_COUNT * 2 }, (_, index) => (index % DICE_SIDES) + 1);
		const parsed = parseDiceQueue(`?rolls=${values.join(",")}`);

		expect(parsed.strict).toBe(true);
		expect(parsed.error).toBeNull();
		expect(parsed.queue).toEqual([
			values.slice(0, DICE_COUNT),
			values.slice(DICE_COUNT, DICE_COUNT * 2),
		]);
	});

	it("treats an empty rolls parameter as random dice rather than a malformed queue", () => {
		expect(parseDiceQueue("?rolls=")).toEqual({ queue: [], strict: false, error: null });
	});

	it("fails closed for out-of-range and fractional queue values", () => {
		const invalidQueues = [
			Array.from({ length: DICE_COUNT }, () => DICE_SIDES + 1).join(","),
			Array.from({ length: DICE_COUNT }, () => 1.5).join(","),
		];

		for (const rolls of invalidQueues) {
			const parsed = parseDiceQueue(`?rolls=${rolls}`);
			expect(parsed.strict).toBe(true);
			expect(parsed.queue).toEqual([]);
			expect(parsed.error).toContain(`${DICE_SIDES}`);
		}
	});
});
