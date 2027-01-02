import { describe, expect, it } from "vitest";
import {
	ENHANCED_CAPTURE_MAX_MS,
	ENHANCED_CAPTURE_MIN_MS,
	ENHANCED_WARP_MAX_MS,
	ENHANCED_WARP_MIN_MS,
	instantPacing,
	planPacing,
	TURN_CEILING_MS,
} from "./pacing";

describe("planPacing — staged 3D turn budgets (DESIGN-BRIEF §5)", () => {
	it("keeps every roll scenario inside the 3.2s worst-case ceiling", () => {
		for (let steps = 1; steps <= 12; steps += 1) {
			for (const warp of [false, true]) {
				for (const capture of [false, true]) {
					const pacing = planPacing(steps, warp, capture);
					expect(pacing.total).toBeLessThanOrEqual(TURN_CEILING_MS);
				}
			}
		}
	});

	it("keeps hop durations in the readable 160–220ms band for short rolls", () => {
		for (let steps = 1; steps <= 8; steps += 1) {
			const pacing = planPacing(steps, false, false);
			expect(pacing.hop).toBeGreaterThanOrEqual(160);
			expect(pacing.hop).toBeLessThanOrEqual(220);
		}
	});

	it("never zips a flight: total flight time stays ≥ 160ms per tile", () => {
		for (let steps = 1; steps <= 12; steps += 1) {
			const pacing = planPacing(steps, steps >= 10, false);
			expect(steps * pacing.hop).toBeGreaterThanOrEqual(steps * 159);
		}
	});

	it("gives warp and capture beats a visible duration when they fire", () => {
		const warp = planPacing(2, true, false);
		expect(warp.warp).toBeGreaterThanOrEqual(420);
		expect(warp.warp).toBeLessThanOrEqual(800);
		expect(warp.capture).toBe(0);

		const capture = planPacing(4, false, true);
		expect(capture.capture).toBeGreaterThanOrEqual(350);
		expect(capture.capture).toBeLessThanOrEqual(700);
		expect(capture.warp).toBe(0);
	});

	it("compresses the tumble for long flights", () => {
		expect(planPacing(12, false, false).tumble).toBeLessThan(planPacing(3, false, false).tumble);
	});

	it("instant pacing collapses every beat to 0ms (prefers-reduced-motion)", () => {
		const pacing = instantPacing();
		expect(pacing.total).toBe(0);
		expect(pacing.hop).toBe(0);
		expect(pacing.tumble).toBe(0);
		expect(pacing.warp).toBe(0);
	});
});

describe("planPacing — Enhanced Visuals set-piece bands (M5)", () => {
	it("holds the 3.2s ceiling for every enhanced roll scenario", () => {
		for (let steps = 1; steps <= 12; steps += 1) {
			for (const warp of [false, true]) {
				for (const capture of [false, true]) {
					const pacing = planPacing(steps, warp, capture, true);
					expect(pacing.total).toBeLessThanOrEqual(TURN_CEILING_MS);
				}
			}
		}
	});

	it("sizes enhanced warp and capture inside the DESIGN-BRIEF bands", () => {
		for (let steps = 1; steps <= 12; steps += 1) {
			const warp = planPacing(steps, true, false, true);
			expect(warp.warp).toBeGreaterThanOrEqual(ENHANCED_WARP_MIN_MS);
			expect(warp.warp).toBeLessThanOrEqual(ENHANCED_WARP_MAX_MS);

			const capture = planPacing(steps, false, true, true);
			expect(capture.capture).toBeGreaterThanOrEqual(ENHANCED_CAPTURE_MIN_MS);
			expect(capture.capture).toBeLessThanOrEqual(ENHANCED_CAPTURE_MAX_MS);
		}
	});

	it("never zips the enhanced flight: hops stay ≥ 160ms per tile", () => {
		for (let steps = 1; steps <= 12; steps += 1) {
			for (const warp of [false, true]) {
				for (const capture of [false, true]) {
					const pacing = planPacing(steps, warp, capture, true);
					expect(pacing.hop).toBeGreaterThanOrEqual(160);
					expect(pacing.hop).toBeLessThanOrEqual(220);
				}
			}
		}
	});

	it("folds the arrival read into the enhanced special spin-up", () => {
		expect(planPacing(5, true, false, true).arrival).toBe(0);
		expect(planPacing(5, false, true, true).arrival).toBe(0);
		// No special → the classic arrival pause survives.
		expect(planPacing(5, false, false, true).arrival).toBeGreaterThan(0);
	});

	it("leaves classic pacing untouched when enhanced is off", () => {
		const classic = planPacing(12, true, false);
		expect(classic.warp).toBeLessThanOrEqual(800);
		expect(classic.arrival).toBeGreaterThan(0);
		expect(planPacing(12, true, false, false)).toEqual(classic);
	});
});
