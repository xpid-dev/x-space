import { describe, expect, it } from "vitest";
import { createGame, endTurn, rollDiceAndMove } from "$lib/engine/game";
import type { GameState } from "$lib/engine/types";
import {
	clearSave,
	decodeGame,
	parseGameState,
	readSave,
	SAVE_SCHEMA_VERSION,
	SAVE_STORAGE_KEY,
	SAVE_VERSION_KEY,
	type StorageLike,
	serializeGame,
	summarizeSave,
	writeSave,
} from "./persistence";

class MemoryStorage implements StorageLike {
	private values = new Map<string, string>();

	getItem(key: string): string | null {
		return this.values.get(key) ?? null;
	}

	setItem(key: string, value: string): void {
		this.values.set(key, value);
	}

	removeItem(key: string): void {
		this.values.delete(key);
	}

	has(key: string): boolean {
		return this.values.has(key);
	}
}

function playingState(): GameState {
	return endTurn(rollDiceAndMove(createGame(2), () => 0.1));
}

describe("save serialization", () => {
	it("round-trips a live game with an explicit schema version", () => {
		const state = playingState();
		const storage = new MemoryStorage();

		expect(writeSave(state, storage, 1_700_000_000_000)).toBe(true);
		expect(storage.getItem(SAVE_VERSION_KEY)).toBe(String(SAVE_SCHEMA_VERSION));

		const raw = JSON.parse(storage.getItem(SAVE_STORAGE_KEY) ?? "{}");
		expect(raw.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
		expect(raw.savedAt).toBe(1_700_000_000_000);

		const result = readSave(storage);
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.save.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
		expect(result.save.state.currentPlayerIndex).toBe(state.currentPlayerIndex);
		expect(result.save.state.players.map((player) => player.position)).toEqual(
			state.players.map((player) => player.position),
		);
		expect(result.save.state.players.map((player) => player.credits)).toEqual(
			state.players.map((player) => player.credits),
		);
		expect(result.save.state.log.map((entry) => entry.message)).toEqual(
			state.log.map((entry) => entry.message),
		);
	});

	it("restores decks, ownership, debts, and held cards exactly", () => {
		const base = createGame(3);
		const state: GameState = {
			...base,
			ownership: {
				1: { ownerId: 0, upgrades: 3, mortgaged: false },
				2: { ownerId: 2, upgrades: 4, mortgaged: true },
			},
			pendingDebt: { debtorId: 1, creditorId: 0, amount: 210, reason: "rent on Mercury" },
			modifiers: { quickStart: true, turnLimit: true, hostileTakeover: true },
			players: base.players.map((player, index) =>
				index === 1 ? { ...player, heldCards: ["subspace-escape-thrusters"] } : { ...player },
			),
			phase: "awaiting-liquidation",
			round: 7,
			turn: 19,
		};

		const decoded = decodeGame(serializeGame(state));
		expect(decoded.ok).toBe(true);
		if (!decoded.ok) return;
		expect(decoded.save.state.ownership).toEqual(state.ownership);
		expect(decoded.save.state.pendingDebt).toEqual(state.pendingDebt);
		expect(decoded.save.state.modifiers).toEqual(state.modifiers);
		expect(decoded.save.state.players[1]?.heldCards).toEqual(["subspace-escape-thrusters"]);
		expect(decoded.save.state.round).toBe(7);
	});

	it("reports a missing save without throwing", () => {
		expect(readSave(new MemoryStorage())).toEqual({ ok: false, issue: "missing" });
		expect(decodeGame(null)).toEqual({ ok: false, issue: "missing" });
	});

	it("rejects corrupt JSON and clears the bad value", () => {
		const storage = new MemoryStorage();
		storage.setItem(SAVE_STORAGE_KEY, "{ not json ");

		expect(readSave(storage)).toEqual({ ok: false, issue: "corrupt" });
		expect(storage.has(SAVE_STORAGE_KEY)).toBe(false);
		expect(storage.has(SAVE_VERSION_KEY)).toBe(false);
	});

	it("rejects incompatible schema versions and clears the save", () => {
		const storage = new MemoryStorage();
		storage.setItem(
			SAVE_STORAGE_KEY,
			JSON.stringify({ schemaVersion: SAVE_SCHEMA_VERSION + 1, state: createGame(2) }),
		);
		storage.setItem(SAVE_VERSION_KEY, String(SAVE_SCHEMA_VERSION + 1));

		expect(readSave(storage)).toEqual({ ok: false, issue: "incompatible" });
		expect(storage.has(SAVE_STORAGE_KEY)).toBe(false);
	});

	it("rejects a payload with a broken player count or ownership index", () => {
		const state = createGame(2);
		const tooFewPlayers = { ...state, players: state.players.slice(0, 1) };
		expect(parseGameState(tooFewPlayers)).toBeNull();

		const badOwnership = { ...state, ownership: { 99: { ownerId: 0, upgrades: 0 } } };
		expect(parseGameState(badOwnership)).toBeNull();

		const badOwner = { ...state, ownership: { 1: { ownerId: 9, upgrades: 0 } } };
		expect(parseGameState(badOwner)).toBeNull();

		const badPhase = { ...state, phase: "awaiting-tacos" };
		expect(parseGameState(badPhase)).toBeNull();

		const badPlayer = {
			...state,
			players: state.players.map((player, index) =>
				index === 0 ? { ...player, credits: Number.NaN } : player,
			),
		};
		expect(parseGameState(badPlayer)).toBeNull();

		const badDeck = {
			...state,
			decks: {
				...state.decks,
				"cosmic-anomaly": { drawPile: ["not-a-card"], discardPile: [], shuffled: false },
			},
		};
		expect(parseGameState(badDeck)).toBeNull();

		const badHeldCard = {
			...state,
			players: state.players.map((player, index) =>
				index === 0 ? { ...player, heldCards: ["missing-card"] } : player,
			),
		};
		expect(parseGameState(badHeldCard)).toBeNull();
	});

	it("normalizes recoverable drift instead of discarding the save", () => {
		const state = createGame(2);
		const drifted = {
			...state,
			players: state.players.map((player, index) =>
				index === 0 ? { ...player, position: 31, credits: 1200.4 } : player,
			),
			turn: 0,
			round: -3,
			decks: state.decks,
		};

		const parsed = parseGameState(drifted);
		expect(parsed).not.toBeNull();
		expect(parsed?.players[0]?.position).toBe(3);
		expect(parsed?.players[0]?.credits).toBe(1200);
		expect(parsed?.turn).toBe(1);
		expect(parsed?.round).toBe(1);
	});

	it("clears saves on demand", () => {
		const storage = new MemoryStorage();
		writeSave(createGame(4), storage);
		expect(storage.has(SAVE_STORAGE_KEY)).toBe(true);
		clearSave(storage);
		expect(storage.has(SAVE_STORAGE_KEY)).toBe(false);
		expect(storage.has(SAVE_VERSION_KEY)).toBe(false);
	});

	it("summarizes a save for the resume prompt", () => {
		const state = playingState();
		const summary = summarizeSave({ schemaVersion: SAVE_SCHEMA_VERSION, savedAt: 42, state });
		expect(summary.playerCount).toBe(2);
		expect(summary.playerNames).toEqual(state.players.map((player) => player.name));
		expect(summary.currentPlayerName).toBe(state.players[state.currentPlayerIndex]?.name);
		expect(summary.turn).toBe(state.turn);
		expect(summary.savedAt).toBe(42);
	});
});
