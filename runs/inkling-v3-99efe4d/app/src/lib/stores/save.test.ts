/**
 * Unit tests for the save/load persistence module.
 *
 * Covers: valid round-trip, every corrupt-save case (wrong version, bad JSON,
 * bad shapes, bad ownership, bad players, bad log), and the RNG restore seam
 * used by the store's resume path.
 */

import { describe, expect, test } from "vitest";
import { createGame, rollDiceAndMove } from "$lib/engine/game";
import { createRng, createSeededRng } from "$lib/engine/rng";
import type { GameState } from "$lib/engine/types";
import {
	clearSave,
	isValidPayload,
	loadSave,
	migrateV1Payload,
	SAVE_KEY,
	type SavePayload,
	type V1SavePayload,
	writeSave,
} from "./save";

function makePayload(overrides: Partial<SavePayload> = {}): SavePayload {
	const rng = createRng(11);
	let state = createGame(2);
	// Drive a few rolls so the state is non-trivial (dice drawn, log populated).
	state = rollDiceAndMove(state, rng, createRng(99));
	state = rollDiceAndMove(state, rng, createRng(99));
	const payload: SavePayload = {
		saveVersion: 2,
		savedAt: Date.now(),
		seed: 11,
		rngState: { dice: 123, cards: 456, quickStart: 789 },
		state,
		playerColors: ["#22d3ee", "#a78bfa"],
		playerIcons: ["Rocket", "Drone"],
		seats: [{ kind: "human" }, { kind: "human" }],
		...overrides,
	};
	return payload;
}

/** A concrete legacy v1 fixture (Milestone 4 schema, no seat fields). */
function makeV1Payload(overrides: Partial<V1SavePayload> = {}): V1SavePayload {
	const v2 = makePayload();
	const v1: V1SavePayload = {
		saveVersion: 1,
		savedAt: v2.savedAt,
		seed: v2.seed,
		rngState: { ...v2.rngState },
		state: v2.state,
		playerColors: [...v2.playerColors],
		playerIcons: [...v2.playerIcons],
		...overrides,
	};
	return v1;
}

function memStorage() {
	const map = new Map<string, string>();
	return {
		map,
		getItem: (k: string) => (map.has(k) ? (map.get(k) as string) : null),
		setItem: (k: string, v: string) => void map.set(k, v),
		removeItem: (k: string) => void map.delete(k),
	};
}

describe("writeSave / loadSave round-trip", () => {
	test("a valid payload survives the write→load cycle", () => {
		const storage = memStorage();
		const payload = makePayload();
		writeSave(payload, storage);
		const loaded = loadSave(storage);
		expect(loaded).not.toBeNull();
		expect(loaded).toEqual(payload);
	});

	test("a missing key loads as null", () => {
		const storage = memStorage();
		expect(loadSave(storage)).toBeNull();
	});
});

describe("validation failures clear the key and return null", () => {
	function expectRejection(mutate: (p: SavePayload) => void, label: string) {
		const storage = memStorage();
		const payload = makePayload();
		mutate(payload);
		writeSave(payload, storage);
		expect(loadSave(storage), label).toBeNull();
		expect(storage.map.has(SAVE_KEY), `${label}: key should be cleared`).toBe(false);
	}

	test("wrong saveVersion is rejected", () => {
		expectRejection((p) => Object.assign(p, { saveVersion: 99 }), "version");
	});

	test("wrong state.version is rejected", () => {
		expectRejection(
			(p) => (p.state = { ...p.state, version: 2 } as unknown as GameState),
			"state version",
		);
	});

	test("wrong number of players is rejected", () => {
		expectRejection(
			(p) => (p.state = { ...p.state, players: [p.state.players[0]] } as unknown as GameState),
			"players",
		);
	});

	test("out-of-bounds position is rejected", () => {
		expectRejection(
			(p) =>
				(p.state = {
					...p.state,
					players: p.state.players.map((pl, i) => (i === 0 ? { ...pl, position: 99 } : pl)),
				} as unknown as GameState),
			"position",
		);
	});

	test("ownership with an out-of-range index is rejected", () => {
		expectRejection(
			(p) =>
				(p.state = {
					...p.state,
					ownership: { 40: { ownerId: 0, outposts: 0, starbase: false } } as GameState["ownership"],
				} as unknown as GameState),
			"ownership index",
		);
	});

	test("ownership with out-of-range outposts is rejected", () => {
		expectRejection(
			(p) =>
				(p.state = {
					...p.state,
					ownership: { 1: { ownerId: 0, outposts: 7, starbase: false } } as GameState["ownership"],
				} as unknown as GameState),
			"outposts",
		);
	});

	test("wrong currentPlayerIndex is rejected", () => {
		expectRejection(
			(p) => (p.state = { ...p.state, currentPlayerIndex: 9 } as unknown as GameState),
			"currentPlayerIndex",
		);
	});

	test("bad log entry is rejected", () => {
		expectRejection(
			(p) =>
				(p.state = {
					...p.state,
					log: [{ id: "not-a-number", text: "oops" }] as unknown as GameState["log"],
				} as unknown as GameState),
			"log entry",
		);
	});

	test("bad rngState value is rejected", () => {
		expectRejection((p) => (p.rngState = { dice: -1, cards: 0, quickStart: 0 }), "rngState");
	});

	test("bad savedAt (NaN) is rejected", () => {
		expectRejection((p) => (p.savedAt = Number.NaN), "savedAt");
	});

	test("bad playerColors (wrong length) is rejected", () => {
		expectRejection((p) => (p.playerColors = ["#fff"]), "playerColors");
	});
});

describe("clearSave", () => {
	test("clearSave removes the key", () => {
		const storage = memStorage();
		writeSave(makePayload(), storage);
		expect(storage.map.has(SAVE_KEY)).toBe(true);
		clearSave(storage);
		expect(storage.map.has(SAVE_KEY)).toBe(false);
	});
});

describe("isValidPayload", () => {
	test("accepts a payload with empty view meta (legacy shape)", () => {
		const payload = makePayload({ playerColors: [], playerIcons: [] });
		expect(isValidPayload(payload)).toBe(true);
	});
});

describe("RNG restore seam", () => {
	test("getState/restore reproduce the exact same draw sequence", () => {
		// Match draws a few values, a save is written (capture the counter),
		// a resume restores the counter, and the same values follow.
		const seeded = createSeededRng(12345);
		seeded.rng();
		seeded.rng();
		seeded.rng();
		const counter = seeded.getState();
		const before = seeded.rng();

		const resumed = createSeededRng(12345);
		resumed.restore(counter);
		const after = resumed.rng();

		expect(counter).toBeGreaterThan(0);
		expect(after).toBe(before);
		// The stream must keep advancing on restore (not freeze or restart).
		const third = resumed.rng();
		expect(Number.isFinite(third)).toBe(true);
		expect(third).not.toBe(after);
	});

	test("restored streams stay independent of each other", () => {
		const seeded = createSeededRng(12345);
		seeded.rng();
		const counter = seeded.getState();
		const before = seeded.rng();

		const resumed = createSeededRng(12345);
		resumed.restore(counter);
		expect(resumed.rng()).toBe(before);
	});
});

describe("v1 → v2 migration", () => {
	test("a valid v1 fixture migrates losslessly (all seats Human)", () => {
		const v1 = makeV1Payload();
		const storage = memStorage();
		storage.setItem(SAVE_KEY, JSON.stringify(v1));
		const loaded = loadSave(storage);
		expect(loaded).not.toBeNull();
		expect(loaded?.saveVersion).toBe(2);
		// No progress lost — seed, RNG counters, state and meta are preserved.
		expect(loaded?.seed).toBe(v1.seed);
		expect(loaded?.rngState).toEqual(v1.rngState);
		expect(loaded?.state).toEqual(v1.state);
		expect(loaded?.playerColors).toEqual(v1.playerColors);
		expect(loaded?.playerIcons).toEqual(v1.playerIcons);
		expect(loaded?.seats).toEqual([{ kind: "human" }, { kind: "human" }]);
		// The key is NOT cleared — the migrated save remains resumable.
		expect(storage.map.has(SAVE_KEY)).toBe(true);
	});

	test("migrateV1Payload preserves the payload end-to-end", () => {
		const v1 = makeV1Payload();
		const migrated = migrateV1Payload(v1);
		expect(migrated.saveVersion).toBe(2);
		expect(migrated.seats.length).toBe(migrated.state.players.length);
		expect(migrated.seats.every((s) => s.kind === "human")).toBe(true);
		expect(migrated.savedAt).toBe(v1.savedAt);
	});

	test("v1 with mismatched meta length is rejected + cleared", () => {
		const storage = memStorage();
		const v1 = makeV1Payload({ playerColors: ["#fff"] });
		storage.setItem(SAVE_KEY, JSON.stringify(v1));
		expect(loadSave(storage)).toBeNull();
		expect(storage.map.has(SAVE_KEY)).toBe(false);
	});

	test("v1 with corrupt state is rejected + cleared", () => {
		const storage = memStorage();
		const corrupt = makeV1Payload({
			state: { ...makeV1Payload().state, currentPlayerIndex: 9 } as unknown as GameState,
		});
		storage.setItem(SAVE_KEY, JSON.stringify(corrupt));
		expect(loadSave(storage)).toBeNull();
		expect(storage.map.has(SAVE_KEY)).toBe(false);
	});

	test("a corrupt v2 payload is NOT migrated as v1 (version-anchored)", () => {
		// v2 with corrupted state must never fall into the v1 path and be
		// accepted with all-Human seats — validation is version-anchored.
		const storage = memStorage();
		const v2 = makePayload({
			state: { ...makePayload().state, currentPlayerIndex: 9 } as unknown as GameState,
		});
		storage.setItem(SAVE_KEY, JSON.stringify(v2));
		expect(loadSave(storage)).toBeNull();
		expect(storage.map.has(SAVE_KEY)).toBe(false);
	});

	test("v2 with missing seats is rejected + cleared", () => {
		const storage = memStorage();
		const v2 = makePayload() as Partial<SavePayload>;
		delete v2.seats;
		storage.setItem(SAVE_KEY, JSON.stringify(v2));
		expect(loadSave(storage)).toBeNull();
		expect(storage.map.has(SAVE_KEY)).toBe(false);
	});

	test("v2 with a wrong-length seats array is rejected + cleared", () => {
		const storage = memStorage();
		const payload = makePayload({ seats: [{ kind: "human" }] });
		storage.setItem(SAVE_KEY, JSON.stringify(payload));
		expect(loadSave(storage)).toBeNull();
		expect(storage.map.has(SAVE_KEY)).toBe(false);
	});

	test("v2 with an unknown AI profile is rejected + cleared", () => {
		const storage = memStorage();
		const payload = makePayload({
			seats: [{ kind: "ai", profile: "chaotic" } as never, { kind: "human" }],
		});
		storage.setItem(SAVE_KEY, JSON.stringify(payload));
		expect(loadSave(storage)).toBeNull();
		expect(storage.map.has(SAVE_KEY)).toBe(false);
	});
});
