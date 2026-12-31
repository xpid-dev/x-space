import { describe, expect, it } from "vitest";
import {
	canPresentMove,
	earthPulseForTile,
	MOTION,
	planTurn,
	specialForMove,
	turnMotionBudget,
	WORST_CASE_MOTION,
} from "./motion";

describe("turn choreography budget", () => {
	it("keeps ordinary, warp, capture, and Earth flyby turns under the 3.2 second ceiling", () => {
		for (let pathLength = 1; pathLength <= 12; pathLength += 1) {
			for (const special of ["none", "warp", "capture"] as const) {
				expect(turnMotionBudget(pathLength, special)).toBeLessThanOrEqual(3200);
				expect(turnMotionBudget(pathLength, special, true)).toBeLessThanOrEqual(3200);
				expect(turnMotionBudget(pathLength, special, false, false)).toBeLessThanOrEqual(3200);
				expect(turnMotionBudget(pathLength, special, true, false)).toBeLessThanOrEqual(3200);
			}
		}
		expect(WORST_CASE_MOTION).toBe(3160);
	});

	it("uses readable per-hop and staged effect durations", () => {
		expect(MOTION.hop).toBeGreaterThanOrEqual(160);
		expect(MOTION.hop).toBeLessThanOrEqual(220);
		expect(MOTION.dice).toBeGreaterThanOrEqual(650);
		expect(MOTION.settle).toBeGreaterThanOrEqual(180);
		expect(MOTION.arrival).toBeGreaterThanOrEqual(180);
		expect(MOTION.warp).toBeGreaterThanOrEqual(750);
		expect(MOTION.capture).toBeGreaterThanOrEqual(700);
		expect(MOTION.earth).toBeGreaterThanOrEqual(600);
	});

	it("overlaps dice recoil with hop one and the arrival pulse with the special tail", () => {
		const ordinary = planTurn(12);
		expect(ordinary).toMatchObject({
			diceEnd: 650,
			movementStart: 650,
			finalHopStart: 2410,
			finalHopEnd: 2570,
			arrivalStart: 2570,
			end: 2750,
		});
		expect(ordinary.finalHopStart - ordinary.movementStart).toBe(11 * MOTION.hop);

		const warp = planTurn(12, "warp");
		expect(warp).toMatchObject({
			specialStart: 2410,
			specialEnd: 3160,
			arrivalStart: 2980,
			end: 3160,
		});
		expect(warp.finalHopEnd).toBe(2570);

		const capture = planTurn(12, "capture");
		expect(capture.specialStart).toBe(2410);
		expect(capture.specialEnd).toBe(3110);
		expect(capture.arrivalStart).toBe(2930);
	});

	it("withholds final move feedback until the choreography has settled", () => {
		for (const kind of ["dice", "settle", "flight", "warp", "capture", "arrival"] as const) {
			expect(canPresentMove(kind, false)).toBe(false);
			expect(canPresentMove(kind, true)).toBe(false);
		}
		expect(canPresentMove("settled", false)).toBe(true);
		expect(canPresentMove("settled", true)).toBe(false);
	});

	it("starts full special effects at the final approach without negative delays", () => {
		for (const special of ["warp", "capture"] as const) {
			const timing = planTurn(12, special);
			if (timing.specialStart === null || timing.specialEnd === null) {
				throw new Error("A special move must have a timed effect");
			}
			expect(timing.specialStart).toBe(timing.finalHopStart);
			expect(timing.specialStart).toBeGreaterThanOrEqual(0);
			expect(timing.specialEnd).toBe(timing.specialStart + MOTION[special]);
			expect(timing.arrivalStart).toBe(timing.specialEnd - MOTION.arrival);
			expect(timing.end).toBe(timing.specialEnd);
		}
		const paid = planTurn(1, "warp", false);
		expect(paid.specialStart).toBe(0);
		expect(paid.specialEnd).toBe(MOTION.warp);
	});

	it("targets Earth flyby feedback only at sector zero", () => {
		const pulsedIndices = Array.from({ length: 28 }, (_, index) => index).filter((index) =>
			earthPulseForTile(index, true),
		);
		expect(pulsedIndices).toEqual([0]);
		expect(earthPulseForTile(0, false)).toBe(false);
	});

	it("classifies warp, capture, and failed trapped rolls without inventing movement", () => {
		expect(specialForMove({ warp: { from: 7, to: 21 }, captured: false, normalPath: [7] })).toBe(
			"warp",
		);
		expect(specialForMove({ warp: null, captured: true, normalPath: [14] })).toBe("capture");
		expect(specialForMove({ warp: null, captured: true, normalPath: [] })).toBe("none");
		expect(specialForMove(null)).toBe("none");
	});

	it("handles no-movement and paid-escape plans without timers", () => {
		expect(planTurn(0)).toMatchObject({ movementStart: 650, end: 830 });
		expect(planTurn(12, "warp", false)).toMatchObject({
			diceEnd: 0,
			movementStart: 0,
			specialStart: 1760,
			specialEnd: 2510,
			end: 2510,
		});
		expect(() => planTurn(-1)).toThrow(RangeError);
	});
});
