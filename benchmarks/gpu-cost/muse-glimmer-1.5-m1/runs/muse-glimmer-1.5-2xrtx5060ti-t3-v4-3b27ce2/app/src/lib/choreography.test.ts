import { describe, expect, it } from "vitest";
import {
	ARRIVAL_MS,
	BLACK_HOLE_MS,
	CHOREOGRAPHY_BUDGET_MS,
	DICE_MS,
	parseDiceQueue,
	planFlight,
	STEP_MAX_MS,
	STEP_MIN_MS,
	WARP_MS,
} from "./choreography.js";

describe("planFlight budgets", () => {
	it("keeps every total/warp/trap combination within step range and the 3200ms ceiling", () => {
		for (let total = 2; total <= 12; total++) {
			for (const [warp, trap] of [
				[false, false],
				[true, false],
				[false, true],
			] as const) {
				const plan = planFlight(total, warp, trap);
				const steps = Math.min(12, total);
				expect(plan.stepMs, `total=${total} warp=${warp} trap=${trap}`).toBeGreaterThanOrEqual(
					STEP_MIN_MS,
				);
				expect(plan.stepMs).toBeLessThanOrEqual(STEP_MAX_MS);
				expect(plan.totalMs).toBeLessThanOrEqual(CHOREOGRAPHY_BUDGET_MS);
				expect(plan.totalMs).toBe(
					DICE_MS +
						plan.stepMs * steps +
						plan.warpMs +
						plan.blackHoleMs -
						plan.specialOverlapMs +
						ARRIVAL_MS,
				);
				expect(plan.diceMs).toBe(DICE_MS);
				expect(plan.arrivalMs).toBe(ARRIVAL_MS);
			}
		}
	});

	it("puts warp and black-hole beats in their DESIGN-BRIEF ranges and budgets them", () => {
		expect(WARP_MS).toBeGreaterThanOrEqual(750);
		expect(WARP_MS).toBeLessThanOrEqual(950);
		expect(BLACK_HOLE_MS).toBeGreaterThanOrEqual(700);
		expect(BLACK_HOLE_MS).toBeLessThanOrEqual(900);
		const warp = planFlight(12, true);
		expect(warp.warpMs).toBe(WARP_MS);
		expect(warp.blackHoleMs).toBe(0);
		const trap = planFlight(12, false, true);
		expect(trap.blackHoleMs).toBe(BLACK_HOLE_MS);
		expect(trap.warpMs).toBe(0);
		expect(trap.totalMs).toBeLessThanOrEqual(CHOREOGRAPHY_BUDGET_MS);
		const plain = planFlight(12);
		expect(plain.warpMs).toBe(0);
		expect(plain.blackHoleMs).toBe(0);
		expect(plain.specialOverlapMs).toBe(0);
	});

	it("only overlaps a special beat when the raw sequence would breach the ceiling", () => {
		expect(planFlight(2, true).specialOverlapMs).toBe(0);
		expect(planFlight(12, true).specialOverlapMs).toBeGreaterThan(0);
		expect(planFlight(12, false, true).specialOverlapMs).toBeGreaterThan(0);
	});
});

describe("parseDiceQueue", () => {
	it("parses valid entries and skips malformed ones", () => {
		expect(parseDiceQueue("3,4;6,6")).toEqual([
			[3, 4],
			[6, 6],
		]);
		expect(parseDiceQueue("0,3;7,1;bad;2;1,2,3;")).toEqual([]);
		expect(parseDiceQueue(null)).toEqual([]);
		expect(parseDiceQueue("")).toEqual([]);
	});
});
