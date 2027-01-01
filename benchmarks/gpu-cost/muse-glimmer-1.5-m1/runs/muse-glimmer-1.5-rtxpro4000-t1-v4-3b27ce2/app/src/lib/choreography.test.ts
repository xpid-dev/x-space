import { describe, expect, it } from "vitest";
import { MAX_TURN_MS, planChoreography } from "./choreography";

describe("planChoreography", () => {
	it.each([false, true])(
		"keeps every roll (0..12 steps, special=%s) within the 3.2s ceiling at >=160ms/tile",
		(hasSpecialBeat) => {
			for (let steps = 0; steps <= 12; steps++) {
				const plan = planChoreography(steps, hasSpecialBeat);
				expect(plan.totalMs).toBeLessThanOrEqual(MAX_TURN_MS);
				expect(plan.perTileMs).toBeGreaterThanOrEqual(160);
				expect(plan.perTileMs).toBeLessThanOrEqual(220);
				expect(plan.diceMs).toBeGreaterThanOrEqual(650);
				expect(plan.diceMs).toBeLessThanOrEqual(850);
				expect(plan.settleMs).toBeGreaterThanOrEqual(180);
				expect(plan.settleMs).toBeLessThanOrEqual(240);
			}
		},
	);

	it("does not compress a 12-step special-beat roll below 160ms/tile (REV-2 regression)", () => {
		const plan = planChoreography(12, true);
		expect(plan.perTileMs).toBeGreaterThanOrEqual(160);
		expect(plan.totalMs).toBeLessThanOrEqual(MAX_TURN_MS);
	});

	it("preserves the nominal pacing for ordinary rolls", () => {
		const plan = planChoreography(6, false);
		expect(plan.diceMs).toBe(700);
		expect(plan.settleMs).toBe(200);
		expect(plan.finalMs).toBe(200);
		expect(plan.perTileMs).toBeGreaterThanOrEqual(160);
		expect(plan.perTileMs).toBeLessThanOrEqual(180);
	});
});
