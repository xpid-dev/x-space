import { describe, expect, it } from "vitest";
import { createGame, rollDiceAndMove } from "$lib/engine/game";
import type { GameState, MoveTrace } from "$lib/engine/types";
import { planTrace } from "./choreography";

function traceOf(state: GameState): MoveTrace {
	const trace = state.lastMove;
	if (!trace) throw new Error("Expected a movement trace");
	return trace;
}

function rolledAt(position: number, ...dice: number[]): GameState {
	const state = {
		...createGame(2),
		players: createGame(2).players.map((player, index) =>
			index === 0 ? { ...player, position } : player,
		),
	};
	const values = [...dice];
	return rollDiceAndMove(state, () => {
		const value = values.shift();
		if (value === undefined) throw new Error("Not enough deterministic dice");
		return value;
	});
}

describe("trace choreography planning", () => {
	it("schedules Earth telemetry for Beta warps and actual dice-path passes", () => {
		const beta = rolledAt(19, 1, 1);
		expect(beta.lastMove?.wormhole).toEqual({ entry: 21, exit: 7 });
		expect(planTrace(traceOf(beta)).earthPulseIndex).toBe(0);

		const alphaWithEarth = rolledAt(23, 6, 6);
		expect(alphaWithEarth.lastMove?.path.indexOf(0)).toBe(4);
		expect(planTrace(traceOf(alphaWithEarth)).earthPulseIndex).toBe(2);

		const longBeta = rolledAt(9, 6, 6);
		const longPlan = planTrace(traceOf(longBeta));
		expect(longPlan.earthPulseIndex).toBe(10);
		expect(longPlan.approachMs + longPlan.resolveMs).toBe(940);
	});
});
