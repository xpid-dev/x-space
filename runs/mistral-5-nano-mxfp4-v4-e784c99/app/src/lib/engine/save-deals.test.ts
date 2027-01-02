import { describe, expect, it } from "vitest";
import { passPurchase } from "./economy";
import { createGame } from "./game";
import { parseSave, SAVE_SCHEMA_VERSION, serializeSave, validateGameState } from "./save";
import { offerTrade } from "./trading";
import type { GameState } from "./types";

function pendingAuction(): GameState {
	const base = createGame(2, undefined, () => 0.5);
	return passPurchase({
		...base,
		players: base.players.map((player, index) =>
			index === 0 ? { ...player, position: 2 } : player,
		),
		phase: "purchase",
		resolution: { kind: "purchase", playerId: 0, space: 2 },
	}).state;
}

function pendingTrade(): GameState {
	const base = createGame(2, undefined, () => 0.5);
	return offerTrade(
		{
			...base,
			holdings: {
				...base.holdings,
				1: { status: "owned", ownerId: 0, kind: "property", tier: 0, mortgaged: false },
				2: { status: "owned", ownerId: 1, kind: "property", tier: 0, mortgaged: true },
			},
		},
		1,
		[{ kind: "sector", space: 1 }],
		[
			{ kind: "sector", space: 2 },
			{ kind: "credits", amount: 100 },
		],
	).state;
}

describe("schema v3 pending deal persistence", () => {
	it("round-trips auction and trade resolutions without duplicating referenced cards", () => {
		for (const state of [pendingAuction(), pendingTrade()]) {
			expect(validateGameState(state)).toEqual(state);
			const envelope = JSON.parse(serializeSave(state)) as Record<string, unknown>;
			expect(envelope.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
			expect(parseSave(envelope)).toEqual(state);
		}
	});

	it("rejects v3-only pending phases inside legacy envelopes", () => {
		const state = pendingAuction();
		expect(() => parseSave({ schemaVersion: 2, state })).toThrow("schema v3");
		const trade = pendingTrade();
		expect(() => parseSave({ schemaVersion: 1, state: trade })).toThrow("schema v3");
	});

	it("rejects a pending trade whose referenced sector changed owners", () => {
		const state = pendingTrade();
		expect(() =>
			validateGameState({
				...state,
				holdings: {
					...state.holdings,
					1: { status: "owned", ownerId: 1, kind: "property", tier: 0, mortgaged: false },
				},
			}),
		).toThrow("ownership");
	});
});
