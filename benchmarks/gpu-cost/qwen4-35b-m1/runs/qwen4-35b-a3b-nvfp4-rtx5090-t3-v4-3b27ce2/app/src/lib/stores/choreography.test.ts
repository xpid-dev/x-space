import { describe, expect, it } from "vitest";
import {
	ARRIVAL_MS,
	CAPTURE_MS_MAX,
	CAPTURE_MS_MIN,
	captureBeats,
	DICE_SETTLE_MS,
	DICE_TUMBLE_MS,
	fxDuration,
	stepDuration,
	TURN_BUDGET_MS,
	WARP_MS_MAX,
	WARP_MS_MIN,
} from "./choreography";

/** Elapsed time after dice tumble + settle + tile-by-tile flight of `steps`. */
function elapsedAfterFlight(steps: number): number {
	let elapsed = DICE_TUMBLE_MS + DICE_SETTLE_MS;
	const stepMs = stepDuration(steps);
	for (let i = 0; i < steps; i++) elapsed += stepMs;
	return elapsed;
}

describe("fxDuration budget clamp (REV-1 regression)", () => {
	it("never lets a floor override the remaining budget", () => {
		// REV-1 worst case: 2950ms elapsed (dice 650 + settle 180 + 12×160
		// flight + 200 arrival) left only 250ms, but the 400ms capture floor
		// used to win, producing a 3350ms turn.
		expect(fxDuration(2950, CAPTURE_MS_MAX)).toBeLessThanOrEqual(TURN_BUDGET_MS - 2950);
		expect(fxDuration(2950, CAPTURE_MS_MAX)).toBe(250);
	});

	it("returns the full duration when the budget allows it", () => {
		expect(fxDuration(0, WARP_MS_MAX)).toBe(WARP_MS_MAX);
		expect(fxDuration(TURN_BUDGET_MS - WARP_MS_MAX, WARP_MS_MAX)).toBe(WARP_MS_MAX);
	});

	it("never returns a negative duration", () => {
		expect(fxDuration(TURN_BUDGET_MS, WARP_MS_MAX)).toBe(0);
		expect(fxDuration(TURN_BUDGET_MS + 500, WARP_MS_MAX)).toBe(0);
	});
});

describe("capture beat sizing keeps worst-case capture turn ≤ 3.2s", () => {
	it("fits every reachable roll total (1–12 flight steps) inside the budget", () => {
		for (let steps = 1; steps <= 12; steps++) {
			const elapsed = elapsedAfterFlight(steps);
			const { arrival, spiral } = captureBeats(elapsed);
			const total = elapsed + arrival + spiral;
			expect(total, `${steps}-step capture turn`).toBeLessThanOrEqual(TURN_BUDGET_MS);
		}
	});

	it("shrinks the arrival pulse instead of the spiral floor (REV-1 case)", () => {
		// 12-step flight → 2750ms elapsed, the exact REV-1 breaching path.
		const elapsed = elapsedAfterFlight(12);
		const { arrival, spiral } = captureBeats(elapsed);
		expect(arrival).toBeLessThan(ARRIVAL_MS);
		expect(spiral).toBeGreaterThanOrEqual(CAPTURE_MS_MIN);
	});

	it("keeps the spiral at its readability floor whenever the budget allows", () => {
		const { spiral } = captureBeats(elapsedAfterFlight(6));
		expect(spiral).toBeGreaterThanOrEqual(CAPTURE_MS_MIN);
		expect(spiral).toBeLessThanOrEqual(CAPTURE_MS_MAX);
	});
});

describe("warp FX stays inside budget and floor", () => {
	it("never breaches the ceiling for any reachable flight length", () => {
		for (let steps = 1; steps <= 12; steps++) {
			const elapsed = elapsedAfterFlight(steps);
			const dur = fxDuration(elapsed, WARP_MS_MAX);
			expect(elapsed + dur, `${steps}-step warp turn`).toBeLessThanOrEqual(TURN_BUDGET_MS);
			expect(dur, `${steps}-step warp floor`).toBeGreaterThanOrEqual(WARP_MS_MIN);
		}
	});
});

describe("plain arrival beat", () => {
	it("fits inside the budget after the longest possible flight", () => {
		expect(elapsedAfterFlight(12) + ARRIVAL_MS).toBeLessThanOrEqual(TURN_BUDGET_MS);
	});
});
