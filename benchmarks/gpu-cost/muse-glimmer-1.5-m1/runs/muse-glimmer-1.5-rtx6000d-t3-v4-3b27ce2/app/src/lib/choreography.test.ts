import { describe, expect, it } from "vitest";
import { planChoreography } from "./choreography";

describe("planChoreography", () => {
	it("keeps every hop within 160–220ms regardless of path length or effect", () => {
		for (let n = 0; n <= 12; n++) {
			for (const hasEffect of [false, true]) {
				const plan = planChoreography(n, hasEffect);
				expect(plan.hopMs).toBeGreaterThanOrEqual(160);
				expect(plan.hopMs).toBeLessThanOrEqual(220);
			}
		}
	});

	it("keeps dice tumble in 650–850ms and effect/arrival in range", () => {
		for (const hasEffect of [false, true]) {
			const plan = planChoreography(7, hasEffect);
			expect(plan.diceMs).toBeGreaterThanOrEqual(650);
			expect(plan.diceMs).toBeLessThanOrEqual(850);
			if (hasEffect) {
				expect(plan.effectMs).toBeGreaterThanOrEqual(750);
				expect(plan.effectMs).toBeLessThanOrEqual(950);
			} else {
				expect(plan.effectMs).toBeGreaterThanOrEqual(180);
				expect(plan.effectMs).toBeLessThanOrEqual(250);
			}
		}
	});

	it("never exceeds the 3.2s worst case for any path length", () => {
		for (let n = 0; n <= 12; n++) {
			for (const hasEffect of [false, true]) {
				expect(planChoreography(n, hasEffect).totalMs).toBeLessThanOrEqual(3200);
			}
		}
	});

	it("spaces hop times by hopMs and starts the effect beat on the last landing", () => {
		const plan = planChoreography(12, true);
		expect(plan.hopTimes).toHaveLength(12);
		for (let i = 1; i < plan.hopTimes.length; i++) {
			expect((plan.hopTimes[i] as number) - (plan.hopTimes[i - 1] as number)).toBe(plan.hopMs);
		}
		// Effect starts when the ship lands on the wormhole tile, not a hop later.
		expect(plan.finalMs).toBe((plan.hopTimes.at(-1) as number) + plan.effectMs);
		expect(plan.totalMs).toBe(650 + 11 * 160 + 750);
	});

	it("handles an empty path (trapped stay) with a single post-dice beat", () => {
		const plan = planChoreography(0, false);
		expect(plan.hopTimes).toEqual([]);
		expect(plan.finalMs).toBe(plan.diceMs + plan.settleMs + plan.effectMs);
	});
});
