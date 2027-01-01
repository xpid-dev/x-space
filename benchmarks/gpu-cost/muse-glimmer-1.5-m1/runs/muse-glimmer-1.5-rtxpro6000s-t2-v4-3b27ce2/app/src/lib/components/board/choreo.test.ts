import { describe, expect, it } from "vitest";
import { ARRIVAL_MS, CAPTURE_MS, DICE_MS, HOP_MS, WARP_MS, worstCaseRollMs } from "./choreo.js";

describe("choreography budget", () => {
	it("keeps the worst-case single roll within the 3.2s ceiling", () => {
		expect(worstCaseRollMs()).toBeLessThanOrEqual(3200);
		// 12 dice steps + warp beat (replacing the warp-step hop) + arrival.
		expect(HOP_MS * 12 + WARP_MS + ARRIVAL_MS).toBeLessThanOrEqual(3200);
	});

	it("keeps beat durations inside the DESIGN-BRIEF section 5 ranges", () => {
		expect(DICE_MS).toBeGreaterThanOrEqual(650);
		expect(HOP_MS).toBeGreaterThanOrEqual(160);
		expect(HOP_MS).toBeLessThanOrEqual(220);
		expect(WARP_MS).toBeGreaterThanOrEqual(750);
		expect(WARP_MS).toBeLessThanOrEqual(950);
		expect(CAPTURE_MS).toBeGreaterThanOrEqual(700);
		expect(CAPTURE_MS).toBeLessThanOrEqual(900);
		expect(ARRIVAL_MS).toBeGreaterThanOrEqual(180);
		expect(ARRIVAL_MS).toBeLessThanOrEqual(250);
	});
});
