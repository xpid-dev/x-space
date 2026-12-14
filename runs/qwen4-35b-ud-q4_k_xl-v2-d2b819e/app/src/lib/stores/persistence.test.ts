/**
 * Milestone 4 — persistence unit tests: schema versioning, structural
 * validation, and graceful recovery from corrupt or incompatible saves.
 *
 * `localStorage` is stubbed in-process (the module reads it defensively), so
 * the suite stays deterministic and never touches a real browser storage.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGame } from "../engine/game";
import type { GameState } from "../engine/types";
import {
	clearSavedGame,
	loadSavedGame,
	SAVE_SCHEMA_VERSION,
	saveGame,
	validateGameState,
} from "./persistence";

const SAVE_KEY = `xspace:save:v${SAVE_SCHEMA_VERSION}`;

class MemoryStorage implements Storage {
	private map = new Map<string, string>();
	get length(): number {
		return this.map.size;
	}
	clear(): void {
		this.map.clear();
	}
	getItem(key: string): string | null {
		return this.map.get(key) ?? null;
	}
	key(index: number): string | null {
		return [...this.map.keys()][index] ?? null;
	}
	removeItem(key: string): void {
		this.map.delete(key);
	}
	setItem(key: string, value: string): void {
		this.map.set(key, value);
	}
}

let storage: MemoryStorage;

beforeEach(() => {
	storage = new MemoryStorage();
	// The persistence module reads `localStorage` defensively per call.
	Object.defineProperty(globalThis, "localStorage", {
		value: storage,
		configurable: true,
		writable: true,
	});
});

afterEach(() => {
	delete (globalThis as { localStorage?: Storage }).localStorage;
});

function matchState(): GameState {
	return createGame(2, { seed: 77 });
}

describe("saveGame / loadSavedGame round-trip", () => {
	it("mirrors a state to storage behind the schema version key and restores it", () => {
		const state = matchState();
		saveGame(state);

		const raw = storage.getItem(SAVE_KEY);
		expect(raw).not.toBeNull();
		const envelope = JSON.parse(raw!) as { version: number; state: GameState };
		expect(envelope.version).toBe(SAVE_SCHEMA_VERSION);

		const restored = loadSavedGame();
		expect(restored).toEqual(state);
	});

	it("survives a JSON round-trip of every engine field (serializable state)", () => {
		const state = matchState();
		saveGame(state);
		expect(loadSavedGame()).toEqual(JSON.parse(JSON.stringify(state)));
	});
});

describe("corrupt and incompatible saves", () => {
	it("discards corrupt JSON without crashing", () => {
		storage.setItem(SAVE_KEY, '{"version":1,"state":{{{');
		expect(loadSavedGame()).toBeNull();
		expect(storage.getItem(SAVE_KEY)).toBeNull(); // payload cleared
	});

	it("discards a save from a different schema version", () => {
		const state = matchState();
		storage.setItem(
			SAVE_KEY,
			JSON.stringify({ version: SAVE_SCHEMA_VERSION + 1, savedAt: 0, state }),
		);
		expect(loadSavedGame()).toBeNull();
		expect(storage.getItem(SAVE_KEY)).toBeNull();
	});

	it("discards a well-formed envelope whose state fails validation", () => {
		const state = matchState();
		const broken = {
			...state,
			ownership: { ...state.ownership, owner: state.ownership.owner.slice(0, 5) },
		};
		storage.setItem(
			SAVE_KEY,
			JSON.stringify({ version: SAVE_SCHEMA_VERSION, savedAt: 0, state: broken }),
		);
		expect(loadSavedGame()).toBeNull();
		expect(storage.getItem(SAVE_KEY)).toBeNull();
	});

	it("returns null (and never throws) when storage is empty", () => {
		expect(loadSavedGame()).toBeNull();
	});
});

describe("validateGameState", () => {
	it("accepts a freshly created match", () => {
		expect(validateGameState(matchState())).not.toBeNull();
	});

	it("rejects non-objects, wrong player counts, and bad phases", () => {
		expect(validateGameState(null)).toBeNull();
		expect(validateGameState("nonsense")).toBeNull();
		expect(validateGameState({ ...matchState(), players: [] })).toBeNull();
		expect(validateGameState({ ...matchState(), phase: "teleport" })).toBeNull();
		expect(validateGameState({ ...matchState(), turn: 0 })).toBeNull();
	});

	it("rejects malformed ownership, decks, and pending decisions", () => {
		const state = matchState();
		expect(
			validateGameState({
				...state,
				ownership: { ...state.ownership, owner: Array(28).fill("seven") },
			}),
		).toBeNull();
		expect(validateGameState({ ...state, decks: {} })).toBeNull();
		expect(validateGameState({ ...state, pending: { kind: "buy" } })).toBeNull();
	});
});

describe("clearSavedGame", () => {
	it("removes the persisted match", () => {
		saveGame(matchState());
		expect(storage.getItem(SAVE_KEY)).not.toBeNull();
		clearSavedGame();
		expect(storage.getItem(SAVE_KEY)).toBeNull();
	});
});
