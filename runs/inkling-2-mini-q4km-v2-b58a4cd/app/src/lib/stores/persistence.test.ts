/**
 * Persistence — schema versioning, validation and graceful corruption handling.
 */
import { describe, expect, it } from "vitest";
import { createGame } from "$lib/engine/game";
import { parseSave, SAVE_VERSION } from "./persistence";

const validJson = () => {
	const state = createGame(2);
	return JSON.stringify({ version: SAVE_VERSION, savedAt: new Date().toISOString(), state });
};

describe("persistence", () => {
	it("round-trips a settled game state through the envelope", () => {
		const state = createGame(2);
		const loaded = parseSave(validJson());
		expect(loaded).not.toBeNull();
		expect(loaded?.playerCount).toBe(2);
		expect(loaded?.players).toHaveLength(2);
		expect(loaded?.players[0].name).toBe(state.players[0].name);
		expect(loaded?.players[1].credits).toBe(1500);
		expect(loaded?.properties[1].ownerId).toBeNull();
		expect(loaded?.decks["cosmic-anomaly"].deck.length).toBeGreaterThan(0);
		expect(loaded?.log).toHaveLength(state.log.length);
	});

	it("returns null for unparseable payloads", () => {
		expect(parseSave("not json")).toBeNull();
		expect(parseSave("")).toBeNull();
		expect(parseSave(null)).toBeNull();
		expect(parseSave('{"version":')).toBeNull();
	});

	it("rejects saves from an incompatible schema version", () => {
		const state = createGame(2);
		const json = JSON.stringify({ version: SAVE_VERSION + 1, savedAt: "now", state });
		expect(parseSave(json)).toBeNull();
		const jsonOld = JSON.stringify({ version: "1", savedAt: "now", state });
		expect(parseSave(jsonOld)).toBeNull();
	});

	it("rejects structurally invalid states", () => {
		const state = createGame(2);
		// Wrong player count vs. player array
		const wrongCount = JSON.parse(validJson());
		wrongCount.state.players = wrongCount.state.players.slice(0, 1);
		expect(parseSave(JSON.stringify(wrongCount))).toBeNull();
		// Negative position
		const badPos = JSON.parse(validJson());
		badPos.state.players[0].position = -1;
		expect(parseSave(JSON.stringify(badPos))).toBeNull();
		// Missing property record for a purchasable space
		const noProp = JSON.parse(validJson());
		delete noProp.state.properties["5"];
		expect(parseSave(JSON.stringify(noProp))).toBeNull();
		// Non-array log
		const badLog = JSON.parse(validJson());
		badLog.state.log = "oops";
		expect(parseSave(JSON.stringify(badLog))).toBeNull();
		// player ids not in order
		const badOrder = JSON.parse(validJson());
		badOrder.state.players[1].id = 42;
		expect(parseSave(JSON.stringify(badOrder))).toBeNull();
		expect(state.playerCount).toBe(2);
	});

	it("restores positions, credits and deck state faithfully", () => {
		const state = createGame(2, { names: ["Alpha", "Beta"], quickStart: true });
		state.players[0].position = 9;
		state.players[1].credits = 420;
		state.turnNumber = 7;
		state.roundNumber = 3;
		const state2 = JSON.parse(JSON.stringify({ version: SAVE_VERSION, savedAt: "now", state }));
		expect(parseSave(JSON.stringify(state2))?.players[0].position).toBe(9);
		expect(parseSave(JSON.stringify(state2))?.players[1].credits).toBe(420);
		expect(parseSave(JSON.stringify(state2))?.turnNumber).toBe(7);
		expect(parseSave(JSON.stringify(state2))?.roundNumber).toBe(3);
	});
});
