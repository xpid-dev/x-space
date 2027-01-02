import { describe, expect, it } from "vitest";
import { createGame, rollDiceAndMove } from "$lib/engine/game";
import type { GameState, SpaceIndex } from "$lib/engine/types";
import { resolveDisplayPlayers } from "./display-players";

function stateAt(position: SpaceIndex, inBlackHole = false): GameState {
	const state = createGame(2, undefined, () => 0);
	return {
		...state,
		players: state.players.map((player, index) =>
			index === 0 ? { ...player, position, inBlackHole } : player,
		),
	};
}

describe("resolveDisplayPlayers", () => {
	it("keeps trap telemetry hidden through the arrival hold, then marks the orbit", () => {
		const result = rollDiceAndMove(stateAt(12), [1, 1]);
		const positions: SpaceIndex[] = [12, 0];
		const before = resolveDisplayPlayers(result.state, positions, result, "flying", 0);
		expect(before[0]?.inBlackHole).toBe(false);
		const after = resolveDisplayPlayers(result.state, [14, 0], result, "flying", 1);
		expect(after[0]?.inBlackHole).toBe(false);
		const settled = resolveDisplayPlayers(result.state, [14, 0], result, "settled", 1);
		expect(settled[0]?.inBlackHole).toBe(true);
	});

	it("keeps an escaping ship trapped until the escape event is published", () => {
		const result = rollDiceAndMove(stateAt(14, true), [1, 1]);
		const before = resolveDisplayPlayers(result.state, [14, 0], result, "flying", 0);
		expect(before[0]?.inBlackHole).toBe(true);
		const after = resolveDisplayPlayers(result.state, [16, 0], result, "flying", 1);
		expect(after[0]?.inBlackHole).toBe(false);
	});
});
