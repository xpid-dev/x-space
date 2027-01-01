import { describe, expect, it } from "vitest";
import {
	ARRIVAL_MS,
	CAPTURE_MS,
	DICE_SETTLE_MS,
	DICE_TUMBLE_MS,
	MIN_STEP_MS,
	stepDuration,
	TURN_BUDGET_MS,
	turnPacing,
	WARP_MS,
} from "./choreography";

describe("turnPacing", () => {
	it("never exceeds the 3.2s ceiling for any reachable flight (1–12 steps, any special beat)", () => {
		for (let steps = 1; steps <= 12; steps++) {
			for (const special of [0, CAPTURE_MS, WARP_MS]) {
				const pacing = turnPacing(steps, special);
				expect(pacing.totalMs).toBeLessThanOrEqual(TURN_BUDGET_MS);
				expect(pacing.stepMs).toBeGreaterThan(0);
				expect(pacing.stepMs).toBeLessThanOrEqual(220);
				expect(pacing.totalMs).toBe(
					pacing.diceTumbleMs +
						pacing.diceSettleMs +
						pacing.stepMs * steps +
						pacing.specialMs +
						pacing.arrivalMs,
				);
			}
		}
	});

	it("regresses REV-1: 12-step warp and 12-step capture stay within budget", () => {
		// Old 120ms floor gave 3450ms / 3400ms here.
		expect(turnPacing(12, WARP_MS).totalMs).toBeLessThanOrEqual(TURN_BUDGET_MS);
		expect(turnPacing(12, CAPTURE_MS).totalMs).toBeLessThanOrEqual(TURN_BUDGET_MS);
		expect(stepDuration(12, WARP_MS)).toBe(MIN_STEP_MS);
		expect(stepDuration(12, CAPTURE_MS)).toBe(MIN_STEP_MS);
	});

	it("keeps fixed beats inside their DESIGN-BRIEF ranges when compressing the worst case", () => {
		const pacing = turnPacing(12, WARP_MS);
		expect(pacing.diceTumbleMs).toBeGreaterThanOrEqual(650);
		expect(pacing.diceTumbleMs).toBeLessThanOrEqual(850);
		expect(pacing.diceSettleMs).toBeGreaterThanOrEqual(180);
		expect(pacing.diceSettleMs).toBeLessThanOrEqual(240);
		expect(pacing.specialMs).toBeGreaterThanOrEqual(750);
		expect(pacing.specialMs).toBeLessThanOrEqual(950);
		expect(pacing.arrivalMs).toBeGreaterThanOrEqual(180);
		expect(pacing.arrivalMs).toBeLessThanOrEqual(250);
	});

	it("uses nominal beats for short flights", () => {
		expect(stepDuration(2, 0)).toBe(220);
		expect(stepDuration(7, 0)).toBe(220);
		expect(stepDuration(12, 0)).toBe(170);
		const pacing = turnPacing(3, 0);
		expect(pacing.diceTumbleMs).toBe(DICE_TUMBLE_MS);
		expect(pacing.diceSettleMs).toBe(DICE_SETTLE_MS);
		expect(pacing.arrivalMs).toBe(ARRIVAL_MS);
		expect(pacing.specialMs).toBe(0);
	});

	it("is non-increasing in step count and handles zero steps", () => {
		expect(stepDuration(0, 0)).toBe(0);
		expect(turnPacing(0, 0).stepMs).toBe(0);
		for (let steps = 1; steps < 12; steps++) {
			expect(stepDuration(steps + 1, WARP_MS)).toBeLessThanOrEqual(stepDuration(steps, WARP_MS));
		}
	});
});
