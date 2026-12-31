import { describe, expect, it } from "vitest";
import { MOTION_BUDGET_MS, planRollMotion, planTurnMotion, type SpecialBeat } from "./choreography";

/**
 * Regression coverage for the Black Hole beat planner (REV-1): the two
 * "freed from the Black Hole" engine outcomes must plan distinct beats —
 * doubles escape flies `total` hops, third-trapped-turn auto burn is a
 * stationary fuel-burn beat (ship stays at Sector 14, zero hops).
 */

const trapped = { position: 14, inBlackHole: true } as const;
const free = { position: 14, inBlackHole: false } as const;

describe("planRollMotion — Black Hole escape outcomes", () => {
	it("plans a stationary fuel-burn beat when the third trapped turn auto-burns fuel", () => {
		// Engine: freed in place at 14, −50 CR, no movement.
		const plan = planRollMotion(trapped, free, 7, false);
		expect(plan.special).toBe("fuelBurn");
		expect(plan.steps).toBe(0);
		expect(plan.earthHop).toBeNull();
	});

	it("plans a stationary hold beat on trapped turns 1–2 (no fuel, no flight)", () => {
		const plan = planRollMotion(trapped, { position: 14, inBlackHole: true }, 5, false);
		expect(plan.special).toBe("hold");
		expect(plan.steps).toBe(0);
		expect(plan.earthHop).toBeNull();
	});

	it("plans the full escape flight when doubles free the ship", () => {
		const plan = planRollMotion(trapped, { position: 20, inBlackHole: false }, 6, false);
		expect(plan.special).toBe("none");
		expect(plan.steps).toBe(6);
	});

	it("plans a warp beat if an engine-reported escape move warps", () => {
		// Contract check: whatever warp the engine reports, the view animates it.
		const plan = planRollMotion(trapped, { position: 7, inBlackHole: false }, 7, false);
		expect(plan.special).toBe("warp");
		expect(plan.steps).toBe(7);
	});
});

describe("planRollMotion — normal turns", () => {
	it("plans tile-by-tile hops with the Earth flyby hop index on a wrap", () => {
		const plan = planRollMotion(
			{ position: 26, inBlackHole: false },
			{ position: 2, inBlackHole: false },
			4,
			false,
		);
		expect(plan.special).toBe("none");
		expect(plan.steps).toBe(4);
		expect(plan.earthHop).toBe(2);
	});

	it("plans a warp beat for a wormhole landing", () => {
		const plan = planRollMotion(
			{ position: 5, inBlackHole: false },
			{ position: 21, inBlackHole: false },
			2,
			false,
		);
		expect(plan.special).toBe("warp");
		expect(plan.steps).toBe(2);
	});

	it("plans a capture beat for a Black Hole landing", () => {
		const plan = planRollMotion(
			{ position: 10, inBlackHole: false },
			{ position: 14, inBlackHole: true },
			4,
			false,
		);
		expect(plan.special).toBe("capture");
		expect(plan.steps).toBe(4);
	});

	it("collapses every beat to zero under reduced motion", () => {
		const plan = planRollMotion(
			{ position: 26, inBlackHole: false },
			{ position: 2, inBlackHole: false },
			4,
			true,
		);
		expect(plan.reduced).toBe(true);
		expect(plan.diceMs).toBe(0);
		expect(plan.settleMs).toBe(0);
		expect(plan.arrivalMs).toBe(0);
	});
});

describe("planTurnMotion — pacing", () => {
	it("keeps stationary beats paced (dice still tumble, never a <200ms blink)", () => {
		const plan = planTurnMotion(0, "hold", false);
		expect(plan.reduced).toBe(false);
		expect(plan.diceMs).toBeGreaterThanOrEqual(650);
		expect(plan.settleMs).toBeGreaterThanOrEqual(180);
		expect(plan.arrivalMs).toBeGreaterThanOrEqual(180);
		expect(plan.diceMs + plan.settleMs + plan.arrivalMs).toBeGreaterThanOrEqual(200);
	});

	it("stays inside the 3.2s worst-case budget for plain flights", () => {
		for (let steps = 2; steps <= 12; steps += 1) {
			const plan = planTurnMotion(steps, "none", false);
			const total = plan.diceMs + plan.settleMs + steps * plan.hopMs + plan.arrivalMs;
			expect(total, `${String(steps)}-step flight`).toBeLessThanOrEqual(MOTION_BUDGET_MS);
			expect(plan.hopMs).toBeGreaterThanOrEqual(160);
			expect(plan.hopMs).toBeLessThanOrEqual(220);
		}
	});
});

describe("planRollMotion — special beat coverage", () => {
	it("every special beat produces a finite, non-negative plan", () => {
		const specials: SpecialBeat[] = ["none", "warp", "capture", "hold", "fuelBurn"];
		for (const special of specials) {
			const steps = special === "none" || special === "warp" || special === "capture" ? 5 : 0;
			const plan = planTurnMotion(steps, special, false);
			for (const value of Object.values(plan)) {
				if (typeof value === "number") expect(value).toBeGreaterThanOrEqual(0);
			}
		}
	});
});
