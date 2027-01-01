import { describe, expect, it } from "vitest";
import {
	ARRIVAL_MS,
	DICE_MS,
	DICE_SETTLE_MS,
	ROLL_CEILING_MS,
	STEP_MS,
	WARP_MS,
	worstCaseMs,
} from "./choreography.js";

describe("choreography timing budgets (DESIGN-BRIEF §5)", () => {
	it("dice tumble stays in the 650–850ms budget", () => {
		expect(DICE_MS).toBeGreaterThanOrEqual(650);
		expect(DICE_MS).toBeLessThanOrEqual(850);
	});

	it("dice settle hold stays in the 180–240ms budget", () => {
		expect(DICE_SETTLE_MS).toBeGreaterThanOrEqual(180);
		expect(DICE_SETTLE_MS).toBeLessThanOrEqual(240);
	});

	it("per-tile step stays in the 160–220ms budget", () => {
		expect(STEP_MS).toBeGreaterThanOrEqual(160);
		expect(STEP_MS).toBeLessThanOrEqual(220);
	});

	it("staged warp stays in the 750–950ms budget", () => {
		expect(WARP_MS).toBeGreaterThanOrEqual(750);
		expect(WARP_MS).toBeLessThanOrEqual(950);
	});

	it("arrival beat stays in the 180–250ms budget", () => {
		expect(ARRIVAL_MS).toBeGreaterThanOrEqual(180);
		expect(ARRIVAL_MS).toBeLessThanOrEqual(250);
	});

	it("worst-case roll + 12-tile flight + arrival fits the 3.2s ceiling", () => {
		expect(worstCaseMs(false)).toBeLessThanOrEqual(ROLL_CEILING_MS);
	});

	it("warp is additive on top of the flight, never replaces the settle or arrival beats", () => {
		expect(worstCaseMs(true)).toBe(worstCaseMs(false) + WARP_MS);
	});
});
