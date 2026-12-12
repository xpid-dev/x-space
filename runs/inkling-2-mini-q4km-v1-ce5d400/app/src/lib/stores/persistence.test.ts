import { afterEach, describe, expect, it, vi } from "vitest";
import { createGame } from "$lib/engine/game";
import {
	clearGameSave,
	loadGameSave,
	SAVE_KEY,
	SAVE_VERSION,
	saveGame,
	validateGameState,
} from "./persistence";

/** Minimal in-memory localStorage for the node test environment. */
function stubLocalStorage() {
	const store = new Map<string, string>();
	vi.stubGlobal("localStorage", {
		getItem: (k: string) => store.get(k) ?? null,
		setItem: (k: string, v: string) => void store.set(k, v),
		removeItem: (k: string) => void store.delete(k),
		clear: () => store.clear(),
		key: () => null,
		get length() {
			return store.size;
		},
	});
	return store;
}

describe("game persistence", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("round-trips a fresh match through localStorage", () => {
		stubLocalStorage();
		const state = createGame(2);
		saveGame(state);
		const loaded = loadGameSave();
		expect(loaded).not.toBeNull();
		expect(loaded).toEqual(state);
	});

	it("round-trips a match carrying pending interaction, cards and properties", () => {
		stubLocalStorage();
		const state = createGame(4, {
			speedModifiers: { quickStart: true },
			rng: () => 0.5,
		});
		state.properties[1] = { ownerId: 1, upgrades: 2, mortgaged: false };
		saveGame(state);
		const loaded = loadGameSave();
		expect(loaded?.properties[1]).toEqual({ ownerId: 1, upgrades: 2, mortgaged: false });
		expect(loaded?.speedModifiers.quickStart).toBe(true);
	});

	it("returns null when no save exists", () => {
		stubLocalStorage();
		expect(loadGameSave()).toBeNull();
	});

	it("returns null for corrupt JSON instead of throwing", () => {
		stubLocalStorage();
		localStorage.setItem(SAVE_KEY, "{not json");
		expect(loadGameSave()).toBeNull();
	});

	it("returns null for a mismatched schema version", () => {
		stubLocalStorage();
		localStorage.setItem(
			SAVE_KEY,
			JSON.stringify({
				version: SAVE_VERSION + 99,
				savedAt: new Date().toISOString(),
				state: createGame(2),
			}),
		);
		expect(loadGameSave()).toBeNull();
	});

	it("returns null for saves whose state fails structural validation", () => {
		stubLocalStorage();
		localStorage.setItem(
			SAVE_KEY,
			JSON.stringify({
				version: SAVE_VERSION,
				savedAt: new Date().toISOString(),
				state: { players: [] },
			}),
		);
		expect(loadGameSave()).toBeNull();
	});

	it("clearGameSave removes the payload", () => {
		stubLocalStorage();
		saveGame(createGame(2));
		clearGameSave();
		expect(loadGameSave()).toBeNull();
	});

	it("is safe without localStorage (SSR/node)", () => {
		// No stub — localStorage is undefined in the node test env.
		expect(loadGameSave()).toBeNull();
		expect(() => saveGame(createGame(2))).not.toThrow();
		expect(() => clearGameSave()).not.toThrow();
	});

	it("validateGameState accepts a genuine game state", () => {
		expect(validateGameState(createGame(2))).toBe(true);
	});

	it("validateGameState rejects structurally broken states", () => {
		const state = createGame(2);
		expect(validateGameState(null)).toBe(false);
		expect(validateGameState({ ...state, players: [] })).toBe(false);
		expect(validateGameState({ ...state, turn: 0 })).toBe(false);
		expect(validateGameState({ ...state, currentPlayerIndex: 99 })).toBe(false);
		expect(validateGameState({ ...state, pendingInteraction: { kind: "nope" } })).toBe(false);
		expect(
			validateGameState({
				...state,
				pendingInteraction: { kind: "buy", spaceIndex: 99 },
			}),
		).toBe(false);
		expect(
			validateGameState({
				...state,
				properties: { "3": { ownerId: 1, upgrades: 5, mortgaged: false } },
			}),
		).toBe(false);
		expect(
			validateGameState({
				...state,
				properties: { "0": { ownerId: 1, upgrades: 0, mortgaged: false } },
			}),
		).toBe(false);
	});
});
