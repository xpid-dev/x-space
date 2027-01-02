import { describe, expect, it } from "vitest";
import { drawCard } from "./cards";
import { purchaseProperty } from "./economy";
import { createGame, rollDiceAndMove } from "./game";
import { parseSave, SAVE_SCHEMA_VERSION, serializeSave, validateGameState } from "./save";
import type { GameState } from "./types";

function roundTrip(state: GameState): GameState {
	return parseSave(JSON.parse(serializeSave(state)) as unknown);
}

describe("versioned save validation", () => {
	it("round-trips canonical launch, purchase, and card states", () => {
		const launched = createGame(2, undefined, () => 0.5);
		expect(roundTrip(launched)).toEqual(launched);

		const rolled = rollDiceAndMove(launched, [1, 1], () => 0.5).state;
		expect(roundTrip(rolled)).toEqual(rolled);
		const purchased = purchaseProperty(rolled).state;
		expect(roundTrip(purchased)).toEqual(purchased);

		const cardLaunch: GameState = {
			...launched,
			players: launched.players.map((player) =>
				player.id === 0 ? { ...player, position: 4 } : player,
			),
		};
		const card = drawCard(cardLaunch, "anomaly", () => 0.5);
		expect(roundTrip(card)).toEqual(card);
	});

	it("rejects incompatible envelopes and incomplete strict states", () => {
		const state = createGame(2, undefined, () => 0.5);
		const envelope = JSON.parse(serializeSave(state)) as Record<string, unknown>;
		expect(() => parseSave({ ...envelope, schemaVersion: SAVE_SCHEMA_VERSION + 1 })).toThrow(
			"schema",
		);
		expect(() => parseSave({ schemaVersion: SAVE_SCHEMA_VERSION })).toThrow("game state");
		expect(() => validateGameState({ ...state, modifiers: undefined })).toThrow("modifiers");
		expect(() => validateGameState({ ...state, round: undefined })).toThrow("round");
		expect(() => validateGameState({ ...state, decks: undefined })).toThrow("card decks");
	});

	it("rejects tampered ownership, duplicate cards, and invalid resolutions", () => {
		const state = createGame(2, undefined, () => 0.5);
		const rolled = rollDiceAndMove(state, [1, 1], () => 0.5).state;
		expect(() =>
			validateGameState({
				...rolled,
				holdings: {
					...rolled.holdings,
					2: { status: "owned", ownerId: 99, kind: "property", tier: 0, mortgaged: false },
				},
			}),
		).toThrow("holding");
		expect(() =>
			validateGameState({
				...state,
				decks: {
					...state.decks,
					anomaly: {
						...state.decks.anomaly,
						draw: ["anomaly-gravity-surge", "anomaly-gravity-surge"],
					},
				},
			}),
		).toThrow("deck");
		expect(() => validateGameState({ ...state, phase: "purchase", resolution: null })).toThrow(
			"resolution",
		);
		expect(() =>
			validateGameState({
				...rolled,
				resolution: { kind: "purchase", playerId: 0, space: 1 },
			}),
		).toThrow("location");
	});

	it("keeps legacy normalization explicit and opt-in", () => {
		const state = createGame(2, undefined, () => 0.5) as unknown as Record<string, unknown>;
		delete state.round;
		delete state.modifiers;
		expect(() => validateGameState(state)).toThrow();
		expect(validateGameState(state, { legacy: true }).round).toBe(1);
	});
});
