import { describe, expect, it } from "vitest";
import { CHOREO, planFlight, timingFor } from "./choreography";

/** Total staged duration of one roll, in ms. */
function totalMs(steps: number, special: "warp" | "capture" | undefined): number {
	const t = timingFor(steps, special);
	return t.diceMs + steps * t.stepMs + (special ? t.specialMs : 0) + t.arrivalMs;
}

describe("timingFor budget (≤3.2s worst case, DESIGN-BRIEF §5)", () => {
	it("never exceeds 3200ms for any roll 2..12 with any special beat", () => {
		for (let roll = 2; roll <= 12; roll++) {
			for (const special of [undefined, "warp", "capture"] as const) {
				expect(totalMs(roll, special)).toBeLessThanOrEqual(3200);
			}
		}
	});

	it("keeps the dice tumble at 650ms+ and arrival beat present", () => {
		const t = timingFor(12, "warp");
		expect(t.diceMs).toBeGreaterThanOrEqual(650);
		expect(t.arrivalMs).toBeGreaterThanOrEqual(120);
	});

	it("keeps per-tile hops readable (≥140ms, ≤190ms) even on max warp/capture rolls", () => {
		for (let roll = 2; roll <= 12; roll++) {
			for (const special of [undefined, "warp", "capture"] as const) {
				const { stepMs } = timingFor(roll, special);
				expect(stepMs).toBeGreaterThanOrEqual(140);
				expect(stepMs).toBeLessThanOrEqual(190);
			}
		}
	});

	it("gives special beats real staged time (≥400ms) rather than a blank pause", () => {
		expect(timingFor(12, "warp").specialMs).toBeGreaterThanOrEqual(400);
		expect(timingFor(12, "capture").specialMs).toBeGreaterThanOrEqual(400);
	});

	it("keeps plain 12-tile flights at the full 190ms/tile pace", () => {
		expect(timingFor(12, undefined).stepMs).toBe(190);
	});

	it("compresses steps only when a special beat would breach the ceiling", () => {
		expect(timingFor(12, "warp").stepMs).toBeLessThan(timingFor(12, undefined).stepMs);
		expect(timingFor(3, "warp").stepMs).toBe(190);
	});
});

describe("planFlight", () => {
	it("warps on wormhole landings and captures only on the Black Hole", () => {
		expect(planFlight(0, 7, 21)).toMatchObject({ warpEntry: 7, capture: false });
		expect(planFlight(16, 5, 7)).toMatchObject({ warpEntry: 21, capture: false });
		expect(planFlight(2, 12, 14)).toMatchObject({ capture: true });
		expect(planFlight(0, 3, 3)).toMatchObject({ capture: false });
		expect("warpEntry" in planFlight(0, 3, 3)).toBe(false);
	});

	it("steps tile-by-tile through the dice landing, never through a warp", () => {
		const plan = planFlight(23, 12, 21);
		expect(plan.steps).toHaveLength(12);
		expect(plan.steps.at(-1)).toBe(7);
		expect(plan.steps).not.toContain(8);
	});
});

describe("CHOREO constants", () => {
	it("exposes the staged beats used by the view", () => {
		expect(CHOREO.diceTumbleMs).toBe(650);
		expect(CHOREO.diceSettleMs).toBe(120);
		expect(CHOREO.arrivalMs).toBe(150);
	});
});
