import { describe, expect, it } from "vitest";
import { BLACK_HOLE_INDEX, EARTH_INDEX } from "$lib/engine/board";
import { createGame } from "$lib/engine/game";
import type { GameLogEntry, GameState } from "$lib/engine/types";
import { backwardPath, buildMotionPlan, forwardPath, planDistance } from "./motion";

function clone(state: GameState): GameState {
	return structuredClone(state);
}

function firstPlayer(state: GameState) {
	const player = state.players[0];
	if (!player) throw new Error("The fixture needs a first player.");
	return player;
}

interface EntryInput {
	readonly kind: GameLogEntry["kind"];
	readonly message?: string;
}

function makeTransition(
	previousPosition: number,
	nextPosition: number,
	entries: readonly EntryInput[],
	options: { previousTrapped?: boolean; nextTrapped?: boolean } = {},
): { previous: GameState; next: GameState } {
	const previous = createGame(2);
	const previousPlayer = firstPlayer(previous);
	previousPlayer.position = previousPosition;
	previousPlayer.inBlackHole = options.previousTrapped === true;

	const next = clone(previous);
	const nextPlayer = firstPlayer(next);
	nextPlayer.position = nextPosition;
	nextPlayer.inBlackHole = options.nextTrapped === true;
	for (const entry of entries) {
		next.log.push({
			id: next.nextLogId + next.log.length,
			turn: next.turn,
			playerId: 0,
			kind: entry.kind,
			message: entry.message ?? `${entry.kind} event`,
		});
	}
	return { previous, next };
}

describe("path helpers", () => {
	it("walks forward around the wrap point", () => {
		expect(forwardPath(26, 2)).toEqual([26, 27, 0, 1, 2]);
	});

	it("returns a single tile when origin equals destination", () => {
		expect(forwardPath(5, 5)).toEqual([5]);
	});

	it("walks backwards around the wrap point", () => {
		expect(backwardPath(1, 27)).toEqual([1, 0, 27]);
	});
});

describe("motion plan", () => {
	it("returns no work for a non-movement transition", () => {
		const previous = createGame(2);
		const next = clone(previous);
		expect(buildMotionPlan(previous, next)).toEqual({ movements: [], effects: [] });
	});

	it("steps a normal dice move tile by tile", () => {
		const { previous, next } = makeTransition(0, 5, [{ kind: "move" }]);

		const plan = buildMotionPlan(previous, next);
		expect(plan.movements).toHaveLength(1);
		expect(plan.movements[0]).toMatchObject({
			playerId: 0,
			path: [0, 1, 2, 3, 4, 5],
			warp: null,
			backward: false,
		});
		expect(plan.effects).toEqual([]);
		expect(planDistance(plan)).toBe(5);
	});

	it("reverses the path for card drift", () => {
		const { previous, next } = makeTransition(5, 2, [
			{ kind: "move", message: "Vega drifted backward from sector 5 to sector 2." },
		]);

		const plan = buildMotionPlan(previous, next);
		expect(plan.movements[0]?.path).toEqual([5, 4, 3, 2]);
		expect(plan.movements[0]?.backward).toBe(true);
	});

	it("walks to Wormhole Alpha, then warps to Beta", () => {
		const { previous, next } = makeTransition(0, 21, [{ kind: "warp" }]);

		const plan = buildMotionPlan(previous, next);
		expect(plan.movements[0]?.path).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
		expect(plan.movements[0]?.warp).toEqual({ from: 7, to: 21 });
		expect(plan.effects).toEqual([{ kind: "warp", playerId: 0, spaceIndex: 21 }]);
	});

	it("walks to Wormhole Beta, warps to Alpha, and badges the Earth grant", () => {
		const { previous, next } = makeTransition(14, 7, [{ kind: "warp" }, { kind: "grant" }]);

		const plan = buildMotionPlan(previous, next);
		expect(plan.movements[0]?.path).toEqual([14, 15, 16, 17, 18, 19, 20, 21]);
		expect(plan.movements[0]?.warp).toEqual({ from: 21, to: 7 });
		expect(plan.effects).toEqual([
			{ kind: "earth-flyby", playerId: 0, spaceIndex: EARTH_INDEX, amount: 200 },
			{ kind: "warp", playerId: 0, spaceIndex: 7 },
		]);
	});

	it("marks the Black Hole trap and emits a vortex effect", () => {
		const { previous, next } = makeTransition(0, BLACK_HOLE_INDEX, [{ kind: "black-hole" }], {
			nextTrapped: true,
		});

		const plan = buildMotionPlan(previous, next);
		expect(plan.movements[0]?.path).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
		expect(plan.movements[0]?.trapped).toBe(true);
		expect(plan.effects).toEqual([
			{ kind: "black-hole", playerId: 0, spaceIndex: BLACK_HOLE_INDEX },
		]);
	});

	it("badges a Mission Grant when passing Earth", () => {
		const { previous, next } = makeTransition(26, 2, [{ kind: "move" }, { kind: "grant" }]);

		const plan = buildMotionPlan(previous, next);
		expect(plan.movements[0]?.path).toEqual([26, 27, 0, 1, 2]);
		expect(plan.effects).toEqual([
			{ kind: "earth-flyby", playerId: 0, spaceIndex: EARTH_INDEX, amount: 200 },
		]);
	});

	it("leaves a trapped player stationary when a non-doubles escape fails", () => {
		const { previous, next } = makeTransition(14, 14, [{ kind: "black-hole" }], {
			previousTrapped: true,
			nextTrapped: true,
		});

		expect(buildMotionPlan(previous, next)).toEqual({ movements: [], effects: [] });
	});
});
