import { describe, expect, it } from "vitest";
import type { RollResult } from "$lib/engine/types";
import { CHOREO, planChoreography } from "./choreo";

function plan(stepCount: number, wormhole: RollResult["wormhole"], trapped: boolean) {
	return planChoreography(
		{ steps: Array.from({ length: stepCount }, (_, i) => i + 1), wormhole, trapped },
		false,
	);
}

describe("planChoreography budget (REV-1)", () => {
	it("never exceeds the 3.2s ceiling for any step/warp/capture combination", () => {
		for (let steps = 0; steps <= 12; steps++) {
			for (const wormhole of [null, "alpha", "beta"] as const) {
				for (const trapped of [false, true]) {
					const p = plan(steps, wormhole, trapped);
					expect(p.totalMs).toBeLessThanOrEqual(CHOREO.maxMs);
					if (steps > 0) {
						expect(p.perTileMs).toBeLessThanOrEqual(CHOREO.maxPerTileMs);
						// Warp and capture are mutually exclusive on a landing;
						// the 130ms floor holds for every reachable combination.
						if (wormhole === null || !trapped) {
							expect(p.perTileMs).toBeGreaterThanOrEqual(CHOREO.minPerTileMs);
						}
					}
				}
			}
		}
	});

	it("12-step Earth-pass roll stays under the ceiling without counting the concurrent flyby", () => {
		const p = plan(12, null, false);
		expect(p.totalMs).toBeLessThanOrEqual(CHOREO.maxMs);
		expect(p.flybyMs).toBe(CHOREO.flybyMs);
		// Flyby must not be folded into the sequential total.
		expect(p.totalMs).toBe(p.diceMs + 12 * p.perTileMs + p.arrivalMs);
		expect(p.perTileMs).toBeGreaterThanOrEqual(160);
	});

	it("12-step wormhole roll stays under the ceiling at the largest per-tile interval allowed", () => {
		const p = plan(12, "alpha", false);
		expect(p.totalMs).toBeLessThanOrEqual(CHOREO.maxMs);
		expect(p.warpMs).toBe(CHOREO.warpMs);
		expect(p.perTileMs).toBe(Math.floor((CHOREO.maxMs - p.diceMs - p.warpMs - p.arrivalMs) / 12));
	});

	it("12-step Black Hole capture stays under the ceiling", () => {
		const p = plan(12, null, true);
		expect(p.totalMs).toBeLessThanOrEqual(CHOREO.maxMs);
		expect(p.captureMs).toBe(CHOREO.captureMs);
	});

	it("trapped stay (no steps) has no capture beat", () => {
		const p = plan(0, null, true);
		expect(p.captureMs).toBe(0);
		expect(p.totalMs).toBe(p.diceMs + p.arrivalMs);
	});

	it("reduced motion collapses every beat to 0ms", () => {
		const p = planChoreography({ steps: [1, 2, 3], wormhole: "beta", trapped: true }, true);
		expect(p).toEqual({
			diceMs: 0,
			perTileMs: 0,
			warpMs: 0,
			captureMs: 0,
			arrivalMs: 0,
			flybyMs: 0,
			totalMs: 0,
		});
	});
});
