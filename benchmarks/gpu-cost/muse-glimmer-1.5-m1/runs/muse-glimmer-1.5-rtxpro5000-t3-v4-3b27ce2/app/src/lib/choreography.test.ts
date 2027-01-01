import { describe, expect, it } from "vitest";
import { CHOREOGRAPHY_CEILING_MS, choreographyTotalMs, flightDurations } from "./choreography";

const dicePath = (steps: number): number[] => Array.from({ length: steps }, (_, i) => i + 1);

describe("choreography timing", () => {
	it("never exceeds the 3.2s ceiling for any roll, with or without a warp", () => {
		for (let steps = 1; steps <= 12; steps++) {
			expect(choreographyTotalMs(dicePath(steps))).toBeLessThanOrEqual(CHOREOGRAPHY_CEILING_MS);
			expect(
				choreographyTotalMs([...dicePath(steps), 21], { from: 7, to: 21 }),
			).toBeLessThanOrEqual(CHOREOGRAPHY_CEILING_MS);
			expect(choreographyTotalMs([...dicePath(steps), 7], { from: 21, to: 7 })).toBeLessThanOrEqual(
				CHOREOGRAPHY_CEILING_MS,
			);
		}
	});

	it("keeps the worst cases (12 steps, with and without warp) inside the ceiling", () => {
		// Regression: warp hop used to add a fixed 850ms on top of a budget
		// already spent on dice steps (12-step warp turn took ~4046ms).
		expect(choreographyTotalMs(dicePath(12))).toBeLessThanOrEqual(3200);
		expect(choreographyTotalMs([...dicePath(12), 21], { from: 7, to: 21 })).toBeLessThanOrEqual(
			3200,
		);
		expect(choreographyTotalMs([...dicePath(7), 21], { from: 7, to: 21 })).toBeLessThanOrEqual(
			3200,
		);
	});

	it("returns one duration per path hop, warping as the final, weighted hop", () => {
		const durations = flightDurations([...dicePath(7), 21], { from: 7, to: 21 });
		expect(durations).toHaveLength(8);
		const stepMs = durations[0] ?? 0;
		expect(durations.slice(0, 7).every((ms) => ms === stepMs)).toBe(true);
		expect(durations.at(-1)).toBe(3 * stepMs); // warp weighted 3× a step
	});

	it("keeps every hop readable (never a sub-130ms blink) and steps within 160–220ms when no warp", () => {
		for (let steps = 1; steps <= 12; steps++) {
			for (const ms of flightDurations(dicePath(steps))) {
				expect(ms).toBeGreaterThanOrEqual(160);
				expect(ms).toBeLessThanOrEqual(220);
			}
			for (const ms of flightDurations([...dicePath(steps), 21], { from: 7, to: 21 })) {
				expect(ms).toBeGreaterThanOrEqual(130);
			}
		}
	});

	it("scales step duration down as the roll grows, capped at 220ms for short rolls", () => {
		expect(flightDurations(dicePath(1))).toEqual([220]);
		expect(flightDurations(dicePath(12))).toEqual(Array(12).fill(173));
		expect(flightDurations([])).toEqual([]);
	});
});
