/**
 * Choreography planner tests — pure budget arithmetic, no timers.
 * Pins the ≤ 3.2s worst-case ceiling and the 160–220ms tile pacing.
 */
import { describe, expect, it } from "vitest";
import type { MoveTrace } from "$lib/engine/types";
import { MOTION_BUDGET_MS, planChoreography } from "./choreography";

function trace(overrides: Partial<MoveTrace> = {}): MoveTrace {
	return {
		playerIndex: 0,
		startPos: 0,
		dice: [3, 4],
		isDoubles: false,
		path: [1, 2, 3],
		earthPayout: 0,
		warp: null,
		captured: false,
		escape: null,
		finalPos: 3,
		...overrides,
	};
}

function totalMs(beats: ReturnType<typeof planChoreography>): number {
	return beats.reduce((sum, beat) => sum + beat.durationMs, 0);
}

describe("planChoreography", () => {
	it("collapses to zero beats under reduced motion", () => {
		expect(planChoreography(trace(), true)).toEqual([]);
	});

	it("stages tumble → settle → flight → arrival in order", () => {
		const beats = planChoreography(trace(), false);
		expect(beats.map((beat) => beat.kind)).toEqual([
			"dice-tumble",
			"dice-settle",
			"flight",
			"arrival",
		]);
		expect(beats[0]?.dice).toEqual([3, 4]);
		expect(beats[2]?.path).toEqual([1, 2, 3]);
	});

	it("keeps per-tile pacing inside the 160–220ms readability band", () => {
		for (let pathLen = 1; pathLen <= 12; pathLen += 1) {
			const path = Array.from({ length: pathLen }, (_, i) => i + 1);
			const flight = planChoreography(trace({ path }), false).find(
				(beat) => beat.kind === "flight",
			);
			expect(flight).toBeDefined();
			expect(flight?.tileMs).toBeGreaterThanOrEqual(160);
			expect(flight?.tileMs).toBeLessThanOrEqual(220);
			expect(flight?.durationMs).toBe(pathLen * (flight?.tileMs ?? 0));
		}
	});

	it("fits the 3.2s budget for every roll length, with and without specials", () => {
		for (let pathLen = 1; pathLen <= 12; pathLen += 1) {
			const path = Array.from({ length: pathLen }, (_, i) => i + 1);
			const variants: MoveTrace[] = [
				trace({ path }),
				trace({
					path,
					warp: { from: 7, to: 21, payout: 0 },
					finalPos: 21,
				}),
				trace({ path, warp: { from: 21, to: 7, payout: 200 }, finalPos: 7 }),
				trace({ path, captured: true, finalPos: 14 }),
			];
			for (const variant of variants) {
				expect(totalMs(planChoreography(variant, false))).toBeLessThanOrEqual(MOTION_BUDGET_MS);
			}
		}
	});

	it("compresses the extreme 12-tile warp turn but keeps it readable", () => {
		const path = Array.from({ length: 12 }, (_, i) => i + 1);
		const beats = planChoreography(
			trace({ path, warp: { from: 23, to: 7, payout: 200 }, finalPos: 7 }),
			false,
		);
		expect(totalMs(beats)).toBeLessThanOrEqual(MOTION_BUDGET_MS);
		const flight = beats.find((beat) => beat.kind === "flight");
		expect(flight?.tileMs).toBeGreaterThanOrEqual(160);
		const warp = beats.find((beat) => beat.kind === "warp");
		expect(warp).toBeDefined();
		expect(warp?.durationMs).toBeGreaterThanOrEqual(250);
	});

	it("skips flight and arrival for a trapped miss turn", () => {
		const beats = planChoreography(
			trace({ path: [], finalPos: 14, dice: [1, 2], isDoubles: false }),
			false,
		);
		expect(beats.map((beat) => beat.kind)).toEqual(["dice-tumble", "dice-settle"]);
	});

	it("emits warp after flight (shockwave is the arrival beat) and capture with no arrival", () => {
		const warpBeats = planChoreography(
			trace({ path: [20, 21], warp: { from: 21, to: 7, payout: 200 }, finalPos: 7 }),
			false,
		);
		// The warp set-piece ends with the exit shockwave — no extra arrival beat
		// (keeping the 12-tile warp turn inside the 3.2s ceiling).
		expect(warpBeats.map((beat) => beat.kind)).toEqual([
			"dice-tumble",
			"dice-settle",
			"flight",
			"warp",
		]);

		const captureBeats = planChoreography(
			trace({ path: [13, 14], captured: true, finalPos: 14 }),
			false,
		);
		expect(captureBeats.map((beat) => beat.kind)).toEqual([
			"dice-tumble",
			"dice-settle",
			"flight",
			"capture",
		]);
	});
});
