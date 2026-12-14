/**
 * Deterministic unit tests for the `localStorage` persistence seam
 * (Milestone 4). A minimal `StorageLike` double keeps the suite browser-free:
 * the contract is "trust a save only if it is version-matched, parseable and
 * structurally valid — and delete anything that is not".
 */

import { describe, expect, test } from "vitest";
import { createGame } from "$lib/engine/game";
import type { GameState } from "$lib/engine/types";
import {
	loadSave,
	SAVE_KEY,
	SAVE_SCHEMA_VERSION,
	type StorageLike,
	validateGame,
	writeSave,
} from "./persistence";

class MemoryStorage implements StorageLike {
	readonly map = new Map<string, string>();
	getItem(k: string): string | null {
		return this.map.get(k) ?? null;
	}
	setItem(k: string, v: string): void {
		this.map.set(k, v);
	}
	removeItem(k: string): void {
		this.map.delete(k);
	}
}

function file(game: unknown, version = SAVE_SCHEMA_VERSION): string {
	return JSON.stringify({ version, savedAt: Date.now(), game });
}

function valid(): GameState {
	return createGame(2);
}

describe("save roundtrip", () => {
	test("an exact GameState survives write → read untouched", () => {
		const storage = new MemoryStorage();
		const original = createGame(4);
		original.turn = 77;
		original.properties[5] = { ownerId: "p1", mortgaged: false, buildings: 3 };
		writeSave(storage, original);

		const loaded = loadSave(storage);
		expect(loaded).not.toBeNull();
		expect(loaded?.version).toBe(SAVE_SCHEMA_VERSION);
		expect(loaded?.game).toEqual(original); // deep equality — the EXACT position
	});

	test("a null snapshot clears the slot (finished or abandoned matches are not resumable)", () => {
		const storage = new MemoryStorage();
		writeSave(storage, createGame(2));
		expect(storage.map.get(SAVE_KEY)).toBeDefined();
		writeSave(storage, null);
		expect(loadSave(storage)).toBeNull();
	});

	test("the slot is empty (null) on a virgin install and in headless environments without storage", () => {
		expect(loadSave(new MemoryStorage())).toBeNull();
		expect(loadSave(null)).toBeNull();
	});

	test("a storage that throws (quota, private mode) never takes the page down", () => {
		const hostile: StorageLike = {
			getItem: () => {
				throw new Error("quota");
			},
			setItem: () => {
				throw new Error("quota");
			},
			removeItem: () => {
				throw new Error("quota");
			},
		};
		expect(() => writeSave(hostile, createGame(2))).not.toThrow();
		expect(loadSave(hostile)).toBeNull();
	});
});

describe("corrupt + incompatible saves are reset, never replayed", () => {
	test("unparseable JSON is deleted", () => {
		const storage = new MemoryStorage();
		storage.map.set(SAVE_KEY, `{"version":${SAVE_SCHEMA_VERSION},"game":"not even close"`);
		expect(loadSave(storage)).toBeNull();
		expect(storage.map.has(SAVE_KEY)).toBe(false); // graceful reset: the slot is cleared
	});

	test("a foreign schema version is treated as incompatible and dropped", () => {
		const storage = new MemoryStorage();
		storage.map.set(SAVE_KEY, file(valid(), SAVE_SCHEMA_VERSION + 1));
		expect(loadSave(storage)).toBeNull();
		expect(storage.map.has(SAVE_KEY)).toBe(false);
	});

	test("the slot name itself carries the version, so key collisions skip old readers entirely", () => {
		expect(SAVE_KEY).toContain(String(SAVE_SCHEMA_VERSION));
	});

	test("shape violations are rejected and cleared", () => {
		const broken: ((s: GameState) => unknown)[] = [
			(s) => ({ ...s, players: s.players.slice(0, 1) }), // solo crew is not a match
			(s) => ({ ...s, currentPlayerIndex: 9 }), // controller outside the roster
			(s) => ({ ...s, properties: { "27": { ownerId: "p9", mortgaged: false, buildings: 1 } } }), // phantom owner
			(s) => ({ ...s, properties: { "-3": { ownerId: "p0", mortgaged: false, buildings: 1 } } }), // impossible space
			(s) => ({ ...s, players: s.players.map((p) => ({ ...p, position: 41 })) }), // ship beyond the ring
			(s) => ({ ...s, log: [{ id: 1, playerId: "p0", text: "x", tone: "secret" }] }), // unknown log tone
			(s) => ({ ...s, decks: { ...s.decks, anomaly: { draw: ["not-a-card"], discard: [] } } }), // phantom card
			(s) => ({ ...s, turn: -4 }), // time running backwards
			() => null, // null payload
		];
		for (const mutate of broken) {
			const storage = new MemoryStorage();
			storage.map.set(SAVE_KEY, file(mutate(valid())));
			expect(loadSave(storage)).toBeNull();
			expect(storage.map.has(SAVE_KEY)).toBe(false);
		}
	});

	test("validateGame accepts exactly what createGame produces (mid-turn states too)", () => {
		expect(validateGame(createGame(2))).not.toBeNull();
		const mid = createGame(3, { modifiers: { hostileTakeover: true } });
		mid.phase = "action";
		mid.prompt = { kind: "buy", playerId: "p1", spaceIndex: 5 };
		expect(validateGame(mid)).not.toBeNull(); // a mid-turn snapshot is resumable, prompt and all
	});
});
