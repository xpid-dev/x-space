import { describe, expect, it } from "vitest";
import { captureRemainder, earthDuration, TIMING, warpRemainder } from "./choreography";

describe("choreography set-piece timings", () => {
	it("keeps warp/capture/earth beats inside DESIGN-BRIEF §5 ranges", () => {
		expect(TIMING.warp).toBeGreaterThanOrEqual(750);
		expect(TIMING.warp).toBeLessThanOrEqual(950);
		expect(TIMING.capture).toBeGreaterThanOrEqual(700);
		expect(TIMING.capture).toBeLessThanOrEqual(900);
		expect(earthDuration()).toBeGreaterThanOrEqual(600);
		expect(earthDuration()).toBeLessThanOrEqual(750);
	});

	it("overlaps the first step so the worst case stays within 3.2s", () => {
		const worst = TIMING.dice + 12 * TIMING.step + warpRemainder();
		expect(worst).toBeLessThanOrEqual(3200);
		expect(warpRemainder()).toBe(TIMING.warp - TIMING.step);
		expect(captureRemainder()).toBe(TIMING.capture - TIMING.step);
	});
});
