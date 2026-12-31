import { describe, expect, it } from "vitest";
import {
	ChoreographyRunner,
	type FlightMode,
	getFlybyDelay,
	getMotionPlan,
	MOTION,
} from "./choreography";
import { getWarpPath } from "./engine/board";
import type { MovementResult, WarpDirection } from "./engine/types";

function movement(
	pathLength: number,
	warp: WarpDirection | null = null,
	captured = false,
): MovementResult {
	return {
		from: 0,
		path: Array.from({ length: pathLength }, (_, index) => index + 1),
		destination: pathLength,
		earthGrants: 0,
		warp,
		captured,
		blocked: false,
		escaped: false,
	};
}

describe("motion choreography budget", () => {
	it("keeps a maximum ordinary roll within 3.2 seconds", () => {
		const plan = getMotionPlan(movement(12), false);
		expect(plan.diceTumble).toBe(650);
		expect(plan.diceSettle).toBe(180);
		expect(plan.hop).toBe(160);
		expect(plan.arrival).toBe(180);
		expect(plan.total).toBe(2930);
		expect(plan.total).toBeLessThanOrEqual(3200);
	});

	it("overlaps warp portal approach without skipping entry hops", () => {
		const plan = getMotionPlan(movement(12, "alpha"), false);
		expect(plan.special).toBe("warp");
		expect(plan.specialPre).toBe(500);
		expect(plan.specialPost).toBe(250);
		expect(plan.total).toBe(3180);
		expect(plan.total).toBeLessThanOrEqual(3200);
	});

	it("overlaps Black Hole approach and keeps capture within budget", () => {
		const plan = getMotionPlan(movement(12, null, true), false);
		expect(plan.special).toBe("capture");
		expect(plan.specialPre).toBe(550);
		expect(plan.specialPost).toBe(250);
		expect(plan.total).toBe(3180);
		expect(plan.total).toBeLessThanOrEqual(3200);
	});

	it("collapses every beat to zero under reduced motion", () => {
		const plan = getMotionPlan(movement(12, "beta", true), true);
		expect(plan).toEqual({
			diceTumble: 0,
			diceSettle: 0,
			hop: 0,
			arrival: 0,
			special: null,
			specialPre: 0,
			specialPost: 0,
			total: 0,
		});
		expect(MOTION.hop).toBeGreaterThanOrEqual(160);
	});

	it("exposes a stable flight mode union for the view", () => {
		const modes: readonly FlightMode[] = ["hop-a", "hop-b", "warp", "capture", null];
		expect(modes).toHaveLength(5);
	});

	it("schedules an ordinary Earth flyby at the crossing, not at roll start", () => {
		const move: MovementResult = {
			...movement(4),
			path: [27, 0, 1, 2],
			destination: 2,
			earthGrants: 1,
		};
		const plan = getMotionPlan(move, false);
		expect(getFlybyDelay(move, plan)).toBe(MOTION.hop);
		expect(getFlybyDelay(move, getMotionPlan(move, true))).toBeNull();
	});

	it("schedules Beta's Earth flyby during the warp exit", () => {
		const move: MovementResult = {
			...movement(2, "beta"),
			from: 19,
			path: [20, 21],
			destination: 7,
			earthGrants: 1,
		};
		const plan = getMotionPlan(move, false);
		const delay = getFlybyDelay(move, plan);
		const warpPath = getWarpPath(21);
		const earthStep = warpPath.indexOf(0);
		expect(delay).toBe(
			move.path.length * plan.hop + Math.floor((plan.specialPost * earthStep) / warpPath.length),
		);
		expect(delay).toBeGreaterThan(move.path.length * plan.hop);
	});

	it("cancels pending waits so reduced motion can fast-forward immediately", async () => {
		const runner = new ChoreographyRunner();
		runner.begin();
		const pending = runner.wait(1_000);
		runner.cancel();
		await expect(pending).resolves.toBe(false);
		await expect(runner.wait(0)).resolves.toBe(false);
	});
});
