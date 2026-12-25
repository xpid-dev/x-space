import { describe, expect, it } from "vitest";
import type { MoveResult } from "$lib/engine/types";
import {
	buildMoveAnimationPlan,
	buildMoveTiming,
	type TokenGeometry,
	tokenTransformFor,
} from "./tokenMotion";

function geometry(): TokenGeometry {
	const centers: TokenGeometry["centers"] = {};
	for (let space = 0; space < 28; space += 1) {
		for (let slot = 0; slot < 4; slot += 1) {
			centers[`${space}:${slot}`] = { x: 20 + space * 30, y: 40 + space * 12 };
		}
	}
	return { centers, sizes: { 0: { width: 20, height: 20 } } };
}

function move(overrides: Partial<MoveResult> = {}): MoveResult {
	return {
		playerId: 0,
		from: 0,
		to: 5,
		steps: [1, 2, 3, 4, 5],
		earthGrants: 0,
		trappedByBlackHole: false,
		...overrides,
	};
}

describe("move timing", () => {
	it("keeps the classic non-warp timeline", () => {
		const timing = buildMoveTiming(move(), false);
		expect(timing.durationMs).toBe(460);
		expect(timing.stepMs).toBe(92);
		expect(timing.travelMs).toBe(460);
		expect(timing.warpMs).toBeNull();
		expect(timing.arrivalMs).toBe(460);
	});

	it("uses a bounded enhanced timeline with per-step pulses", () => {
		const timing = buildMoveTiming(move(), true);
		expect(timing.durationMs).toBe(520);
		expect(timing.stepMs).toBe(104);
		const long = buildMoveTiming(
			move({ steps: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], to: 12 }),
			true,
		);
		expect(long.durationMs).toBeLessThanOrEqual(1500);
	});

	it("derives warp and Earth crossing times from canonical movement", () => {
		const warp = move({
			from: 0,
			to: 21,
			steps: [1, 2, 3, 4, 5, 6, 7],
			warp: { from: 7, to: 21 },
		});
		const timing = buildMoveTiming(warp, false);
		expect(timing.durationMs).toBe(936);
		expect(timing.warpMs).toBeCloseTo((936 * 7) / 9, 5);
		expect(timing.arrivalMs).toBe(936);
		expect(timing.earthMs).toBe(936);

		const earth = move({
			from: 26,
			to: 2,
			steps: [27, 0, 1, 2],
			earthGrants: 1,
		});
		expect(buildMoveTiming(earth, false).earthMs).toBe(184);
	});
});

describe("token animation plan", () => {
	it("keeps classic keyframes unchanged and emits no trail", () => {
		const plan = buildMoveAnimationPlan(move(), geometry(), false);
		expect(plan).not.toBeNull();
		if (!plan) return;
		expect(plan.frames).toHaveLength(6);
		expect(plan.frames[0]?.offset).toBe(0);
		expect(plan.frames[5]?.offset).toBe(1);
		expect(plan.frames.every((frame) => !String(frame.transform).includes("scale"))).toBe(true);
		expect(plan.trail).toHaveLength(0);
		expect(plan.durationMs).toBe(460);
	});

	it("adds per-step scale pulses and bounded trail stops in enhanced mode", () => {
		const plan = buildMoveAnimationPlan(move(), geometry(), true);
		expect(plan).not.toBeNull();
		if (!plan) return;
		expect(plan.frames).toHaveLength(11);
		expect(plan.trail).toHaveLength(5);
		let previous = -1;
		for (const frame of plan.frames) {
			const offset = Number(frame.offset);
			expect(offset).toBeGreaterThan(previous);
			expect(offset).toBeLessThanOrEqual(1);
			previous = offset;
		}
		expect(plan.trail[0]?.delayMs).toBe(104);
		expect(plan.trail[4]?.delayMs).toBe(520);
	});

	it("builds warp frames to the destination and returns null for missing geometry", () => {
		const warpMove = move({
			from: 0,
			to: 21,
			steps: [1, 2, 3, 4, 5, 6, 7],
			warp: { from: 7, to: 21 },
		});
		const geo = geometry();
		const plan = buildMoveAnimationPlan(warpMove, geo, true);
		expect(plan).not.toBeNull();
		if (!plan) return;
		expect(plan.frames).toHaveLength(10);
		expect(plan.frames[9]?.transform).toBe(tokenTransformFor(0, 21, geo));
		expect(plan.trail.length).toBe(7);
		expect(buildMoveAnimationPlan(warpMove, { centers: {}, sizes: {} }, true)).toBeNull();
	});
});
