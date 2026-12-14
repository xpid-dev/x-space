import { describe, expect, it } from "vitest";
import { createGame, rollDiceAndMove } from "$lib/engine/game";
import {
	clearPersistedGame,
	isPersistedGame,
	type PersistedGame,
	parsePersistedGame,
	readPersistedGame,
	SAVE_STORAGE_KEY,
	SAVE_VERSION,
	type SaveStorage,
	serializePersistedGame,
	writePersistedGame,
} from "./persistence";

function memoryStorage(): SaveStorage & { data: Map<string, string> } {
	const data = new Map<string, string>();
	return {
		data,
		getItem: (key) => data.get(key) ?? null,
		setItem: (key, value) => {
			data.set(key, value);
		},
		removeItem: (key) => {
			data.delete(key);
		},
	};
}

function sampleSave(): PersistedGame {
	let value = 7;
	const rng = () => {
		value = (value * 16807) % 2147483647;
		return (value - 1) / 2147483646;
	};
	const base = createGame(2, { rng });
	const state = rollDiceAndMove(base, { rng });
	return {
		version: SAVE_VERSION,
		savedAt: 1_700_000_000_000,
		config: {
			playerCount: 2,
			modifiers: { quickStart: false, turnLimit: false, hostileTakeover: false },
		},
		state,
		entries: [{ id: 1, text: "Mission launched.", tone: "info" }],
		headline: "Awaiting orders.",
		headlineTone: "info",
		logId: 1,
	};
}

describe("game auto-save persistence", () => {
	it("uses an explicit schema-versioned storage key", () => {
		expect(SAVE_STORAGE_KEY).toBe("space-monopoly:save:v1");
		expect(SAVE_VERSION).toBe(1);
	});

	it("round-trips a complete game snapshot without loss", () => {
		const storage = memoryStorage();
		const save = sampleSave();
		expect(writePersistedGame(save, storage)).toBe(true);
		expect(storage.data.has(SAVE_STORAGE_KEY)).toBe(true);

		const loaded = readPersistedGame(storage);
		expect(loaded).not.toBeNull();
		expect(loaded).toEqual(save);
		expect(loaded?.state.players).toEqual(save.state.players);
		expect(loaded?.state.holdings).toEqual(save.state.holdings);
		expect(loaded?.state.lastMove).toEqual(save.state.lastMove);
	});

	it("returns null and deletes corrupt JSON saves", () => {
		const storage = memoryStorage();
		storage.setItem(SAVE_STORAGE_KEY, "{not valid json");
		expect(readPersistedGame(storage)).toBeNull();
		expect(storage.data.has(SAVE_STORAGE_KEY)).toBe(false);
	});

	it("rejects and cleans incompatible schema versions", () => {
		const storage = memoryStorage();
		const incompatible = { ...sampleSave(), version: SAVE_VERSION + 1 };
		storage.setItem(SAVE_STORAGE_KEY, JSON.stringify(incompatible));
		expect(parsePersistedGame(storage.getItem(SAVE_STORAGE_KEY))).toBeNull();
		expect(readPersistedGame(storage)).toBeNull();
		expect(storage.data.has(SAVE_STORAGE_KEY)).toBe(false);
	});

	it("rejects tampered state fields instead of loading a broken game", () => {
		const base = sampleSave();
		const mutations: Array<(state: Record<string, unknown>) => void> = [
			(state) => {
				(state.holdings as Array<Record<string, unknown>>)[1].ownerId = 99;
			},
			(state) => {
				(state.players as Array<Record<string, unknown>>)[0].credits = "oops";
			},
			(state) => {
				(state.players as Array<Record<string, unknown>>)[0].position = 99;
			},
			(state) => {
				state.winnerId = 0;
				state.victoryReason = null;
			},
			(state) => {
				state.pending = { kind: "buy", playerId: 0, spaceIndex: 1 };
			},
			(state) => {
				state.modifiers = { quickStart: "yes", turnLimit: false, hostileTakeover: false };
			},
		];

		for (const mutate of mutations) {
			const draft = JSON.parse(JSON.stringify(base)) as Record<string, unknown>;
			mutate(draft.state as Record<string, unknown>);
			expect(isPersistedGame(draft)).toBe(false);
			expect(parsePersistedGame(JSON.stringify(draft))).toBeNull();
		}
	});

	it("degrades gracefully when storage throws or is unavailable", () => {
		const throwing: SaveStorage = {
			getItem: () => {
				throw new Error("blocked");
			},
			setItem: () => {
				throw new Error("quota");
			},
			removeItem: () => {
				throw new Error("blocked");
			},
		};
		expect(readPersistedGame(throwing)).toBeNull();
		expect(writePersistedGame(sampleSave(), throwing)).toBe(false);
		expect(() => clearPersistedGame(throwing)).not.toThrow();
		expect(readPersistedGame(null)).toBeNull();
		expect(writePersistedGame(sampleSave(), null)).toBe(false);
		expect(() => clearPersistedGame(null)).not.toThrow();
	});

	it("serializes strict JSON that matches the parser", () => {
		const save = sampleSave();
		const raw = serializePersistedGame(save);
		expect(typeof raw).toBe("string");
		expect(parsePersistedGame(raw)).toEqual(save);
	});
});
