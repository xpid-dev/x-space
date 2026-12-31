import { describe, expect, it } from "vitest";
import { computeFlightTiming, MOTION } from "./motion";

describe("choreography timing budgets", () => {
	it("keeps every hop inside the readable 160–220ms band", () => {
		for (let steps = 2; steps <= 12; steps += 1) {
			const { hopMs } = computeFlightTiming(steps, false);
			expect(hopMs).toBeGreaterThanOrEqual(MOTION.hopMinMs);
			expect(hopMs).toBeLessThanOrEqual(MOTION.hopMaxMs);
		}
	});

	it("fits the worst-case 12-tile normal turn within 3200ms", () => {
		const timing = computeFlightTiming(12, false);
		expect(timing.totalMs).toBeLessThanOrEqual(MOTION.worstCaseMs);
		// And it is genuinely tight: the budget is fully consumed, not collapsed.
		expect(timing.totalMs).toBeGreaterThanOrEqual(MOTION.worstCaseMs - MOTION.hopMaxMs);
	});

	it("fits every shorter normal turn within the ceiling", () => {
		for (let steps = 2; steps <= 12; steps += 1) {
			expect(computeFlightTiming(steps, false).totalMs).toBeLessThanOrEqual(MOTION.worstCaseMs);
		}
	});

	it("keeps warp turns inside their designed beat bands (ceiling exempt)", () => {
		for (let steps = 2; steps <= 12; steps += 1) {
			const timing = computeFlightTiming(steps, true);
			const hopMs = computeFlightTiming(steps, false).hopMs;
			expect(timing.hopMs).toBe(hopMs);
			expect(timing.totalMs).toBe(
				MOTION.diceTumbleMs + MOTION.diceHoldMs + MOTION.arrivalMs + steps * hopMs + MOTION.warpMs,
			);
			expect(MOTION.warpMs).toBeGreaterThanOrEqual(750);
			expect(MOTION.warpMs).toBeLessThanOrEqual(950);
		}
	});

	it("never zips a flight past in under 200ms total", () => {
		// Even the shortest 2-tile flight stays deliberate.
		expect(computeFlightTiming(2, false).totalMs).toBeGreaterThan(1000);
	});
});
