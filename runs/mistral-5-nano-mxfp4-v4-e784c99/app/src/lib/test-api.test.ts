import { describe, expect, it } from "vitest";
import { createGame, defaultPlayerSetup } from "./engine/game";
import type { GameSetup } from "./engine/types";
import { validateGameState } from "./test-api";

const setup: GameSetup = {
	players: [defaultPlayerSetup(0), defaultPlayerSetup(1)],
	modifiers: { quickStart: false, turnLimit: true, hostileTakeover: false },
};

describe("game fixture normalization", () => {
	it("infers a legacy turn-limit victory reason", () => {
		const state = createGame(2, setup, () => 0);
		const legacy: unknown = {
			...state,
			round: 20,
			currentPlayerIndex: 1,
			phase: "victory",
			resolution: { kind: "victory", winnerId: 1 },
		};
		expect(validateGameState(legacy).resolution).toEqual({
			kind: "victory",
			winnerId: 1,
			reason: "turn-limit",
		});
	});

	it("infers elimination before round 20 and rejects unknown reasons", () => {
		const state = createGame(2, setup, () => 0);
		const players = state.players.map((player) =>
			player.id === 1 ? { ...player, active: false, bankrupt: true } : player,
		);
		const legacy: unknown = {
			...state,
			players,
			phase: "victory",
			resolution: { kind: "victory", winnerId: 0 },
		};
		expect(validateGameState(legacy).resolution).toMatchObject({ reason: "elimination" });
		expect(() =>
			validateGameState({
				...state,
				phase: "victory",
				resolution: { kind: "victory", winnerId: 1, reason: "unknown" },
			}),
		).toThrow("resolution");
	});

	it("defaults only missing modifiers and rejects malformed values", () => {
		const state = createGame(2, setup, () => 0);
		expect(() => validateGameState({ ...state, modifiers: "bad" })).toThrow("modifiers");
		const legacy = validateGameState({ ...state, modifiers: undefined });
		expect(legacy.modifiers).toEqual({
			quickStart: false,
			turnLimit: false,
			hostileTakeover: false,
		});
	});
});
