import { describe, expect, it } from "vitest";
import { createGame, rollDiceAndMove } from "$lib/engine/game";
import type { DiceRoll, Die, GameState } from "$lib/engine/types";
import {
	CAPTURE_SPIRAL_MS,
	EARTH_FLYBY_MS,
	HOP_MS,
	MAX_TURN_MS,
	MOTION_CLEANUP_MS,
	planRollMotion,
	WARP_STREAK_MS,
	warpCrossesEarth,
	warpStepOffsets,
} from "./choreography";

function dice(a: number, b: number): DiceRoll {
	return { a: a as Die, b: b as Die };
}

function at(state: GameState, position: number): GameState {
	return {
		...state,
		players: state.players.map((player, index) => (index === 0 ? { ...player, position } : player)),
	};
}

function lastMove(state: GameState) {
	if (!state.lastMove) throw new Error("Expected a move");
	return state.lastMove;
}

describe("roll motion timelines", () => {
	it("starts warp and capture only after the complete ordinary approach", () => {
		const alpha = lastMove(rollDiceAndMove(at(createGame(2), 25), dice(5, 5)));
		const capture = lastMove(rollDiceAndMove(at(createGame(2), 2), dice(6, 6)));
		for (const [move, duration] of [
			[alpha, WARP_STREAK_MS],
			[capture, CAPTURE_SPIRAL_MS],
		] as const) {
			const timeline = planRollMotion(move);
			const approachEnd = timeline.flightStartMs + timeline.hops.length * HOP_MS;
			expect(timeline.special?.atMs).toBe(approachEnd);
			expect(timeline.special?.durationMs).toBe(duration);
			expect(timeline.endMs).toBeLessThanOrEqual(MAX_TURN_MS);
			for (const [index, hop] of timeline.hops.entries()) {
				expect(hop.atMs).toBe(timeline.flightStartMs + index * HOP_MS);
			}
		}
	});

	it("puts the Beta Earth badge on the Earth waypoint and cleans it up with the warp", () => {
		const move = lastMove(rollDiceAndMove(at(createGame(2), 9), dice(6, 6)));
		const timeline = planRollMotion(move);
		const earthStep = timeline.warpSteps.find((step) => step.space === 0);
		const earth = timeline.earthFlybys[0];
		if (!earthStep || !earth || !timeline.special) throw new Error("Expected Beta warp events");
		expect(earth.atMs).toBe(earthStep.atMs);
		const offsets = warpStepOffsets(move.warpPath);
		expect(offsets.every((offset) => offset >= 0 && offset <= 1)).toBe(true);
		expect(
			offsets.every((offset, index) => index === 0 || offset > (offsets[index - 1] ?? 0)),
		).toBe(true);
		expect(offsets[6]).toBeCloseTo((WARP_STREAK_MS - EARTH_FLYBY_MS) / WARP_STREAK_MS);
		expect(earth.atMs + EARTH_FLYBY_MS + MOTION_CLEANUP_MS).toBe(timeline.endMs);
		expect(timeline.endMs).toBe(timeline.special.atMs + WARP_STREAK_MS + MOTION_CLEANUP_MS);
		expect(timeline.endMs).toBeLessThanOrEqual(MAX_TURN_MS);
	});

	it("keeps a final-hop Earth flyby alive through cleanup without exceeding the turn", () => {
		const move = lastMove(rollDiceAndMove(at(createGame(2), 16), dice(6, 6)));
		const timeline = planRollMotion(move);
		const earth = timeline.earthFlybys[0];
		if (!earth) throw new Error("Expected an Earth crossing");
		expect(earth.atMs).toBe(timeline.motionEndMs);
		expect(timeline.endMs).toBe(earth.atMs + EARTH_FLYBY_MS + MOTION_CLEANUP_MS);
		expect(timeline.endMs).toBeLessThanOrEqual(MAX_TURN_MS);
	});

	it("keeps every engine-generated roll inside the pacing ceiling", () => {
		for (let origin = 0; origin < 28; origin += 1) {
			for (let total = 2; total <= 12; total += 1) {
				const a = Math.min(6, total - 1);
				const move = lastMove(rollDiceAndMove(at(createGame(2), origin), dice(a, total - a)));
				const timeline = planRollMotion(move);
				expect(timeline.endMs).toBeLessThanOrEqual(MAX_TURN_MS);
				if (timeline.special) {
					expect(timeline.special.atMs).toBe(
						timeline.flightStartMs + timeline.hops.length * HOP_MS,
					);
				}
			}
		}
	});
});

describe("warp Earth metadata", () => {
	it("distinguishes Alpha approaches from Beta's Earth-crossing warp", () => {
		const alpha = lastMove(rollDiceAndMove(at(createGame(2), 25), dice(5, 5)));
		const beta = lastMove(rollDiceAndMove(at(createGame(2), 14), dice(3, 4)));
		expect(alpha.earthGrants).toBe(1);
		expect(warpCrossesEarth(alpha)).toBe(false);
		expect(warpCrossesEarth(beta)).toBe(true);
	});
});
