import { describe, expect, it } from "vitest";
import v1Fixture from "$lib/engine/fixtures/v1-save.json";
import v2Fixture from "$lib/engine/fixtures/v2-save.json";
import { createGame } from "$lib/engine/game";
import { parseSaveWithMigration } from "$lib/engine/save";
import {
	clearDispatch,
	clearSavedGame,
	DISPATCH_KEY,
	MUTE_KEY,
	readDispatch,
	readMutedPreference,
	readSavedGame,
	SAVE_KEY,
	type SaveStorage,
	writeDispatch,
	writeMutedPreference,
	writeSavedGame,
} from "./persistence";

class MemoryStorage implements SaveStorage {
	values = new Map<string, string>();
	failGet = false;
	failSet = false;
	failRemove = false;
	getItem(key: string): string | null {
		if (this.failGet) throw new Error("storage unavailable");
		return this.values.get(key) ?? null;
	}
	setItem(key: string, value: string): void {
		if (this.failSet) throw new Error("quota exceeded");
		this.values.set(key, value);
	}
	removeItem(key: string): void {
		if (this.failRemove) throw new Error("storage unavailable");
		this.values.delete(key);
	}
}

describe("persistence adapters", () => {
	it("reads a valid save without changing it", () => {
		const storage = new MemoryStorage();
		const state = createGame(2, undefined, () => 0.5);
		expect(writeSavedGame(storage, state)).toBe(true);
		const before = storage.values.get(SAVE_KEY);
		expect(readSavedGame(storage)).toEqual({ status: "loaded", state });
		expect(storage.values.get(SAVE_KEY)).toBe(before);
	});

	it("immediately rewrites concrete legacy fixtures as v3 without losing controllers", () => {
		for (const fixture of [v1Fixture, v2Fixture]) {
			const storage = new MemoryStorage();
			storage.values.set(SAVE_KEY, JSON.stringify(fixture));
			const result = readSavedGame(storage);
			expect(result.status).toBe("migrated");
			const rewritten = JSON.parse(storage.values.get(SAVE_KEY) ?? "{}") as {
				schemaVersion: number;
				state: unknown;
			};
			expect(rewritten.schemaVersion).toBe(3);
			expect(rewritten.state).toEqual(result.status === "migrated" ? result.state : null);
		}
	});

	it("quarantines corrupt, truncated, and incompatible payloads", () => {
		const storage = new MemoryStorage();
		for (const raw of [
			"not json",
			'{"schemaVersion":3,"state":',
			JSON.stringify({ schemaVersion: 99, state: {} }),
		]) {
			storage.values.set(SAVE_KEY, raw);
			expect(readSavedGame(storage)).toEqual({ status: "invalid" });
			expect(storage.values.has(SAVE_KEY)).toBe(false);
		}
	});

	it("does not report migration until the v3 rewrite succeeds and preserves failed payloads", () => {
		for (const fixture of [v1Fixture, v2Fixture]) {
			const storage = new MemoryStorage();
			const original = JSON.stringify(fixture);
			storage.values.set(SAVE_KEY, original);
			storage.failSet = true;
			const expected = parseSaveWithMigration(fixture).state;
			expect(readSavedGame(storage)).toEqual({ status: "migration-failed", state: expected });
			expect(storage.values.get(SAVE_KEY)).toBe(original);

			storage.failSet = false;
			expect(readSavedGame(storage)).toEqual({ status: "migrated", state: expected });
			const rewritten = JSON.parse(storage.values.get(SAVE_KEY) ?? "{}") as {
				schemaVersion: number;
			};
			expect(rewritten.schemaVersion).toBe(3);
		}
	});

	it("distinguishes failed reads and quarantines and recovers on retry", () => {
		const storage = new MemoryStorage();
		const state = createGame(2, undefined, () => 0.5);
		storage.values.set(SAVE_KEY, "not json");
		storage.failRemove = true;
		expect(readSavedGame(storage)).toEqual({ status: "quarantine-failed" });
		expect(storage.values.get(SAVE_KEY)).toBe("not json");

		storage.failRemove = false;
		expect(readSavedGame(storage)).toEqual({ status: "invalid" });
		expect(storage.values.has(SAVE_KEY)).toBe(false);

		storage.failGet = true;
		expect(readSavedGame(storage)).toEqual({ status: "read-failed" });
		storage.failGet = false;
		expect(writeSavedGame(storage, state)).toBe(true);
		expect(readSavedGame(storage)).toEqual({ status: "loaded", state });
	});

	it("round-trips bounded dispatch telemetry and rejects malformed entries", () => {
		const storage = new MemoryStorage();
		expect(writeDispatch(storage, ["ONE", "TWO"])).toBe(true);
		expect(readDispatch(storage)).toEqual(["ONE", "TWO"]);
		storage.values.set(DISPATCH_KEY, JSON.stringify(["VALID", 4]));
		expect(readDispatch(storage)).toEqual([]);
		expect(clearDispatch(storage)).toBe(true);
		expect(storage.values.has(DISPATCH_KEY)).toBe(false);
	});

	it("quarantines a failed save removal so an old mission cannot resume", () => {
		const storage = new MemoryStorage();
		const state = createGame(2, undefined, () => 0.5);
		storage.values.set(SAVE_KEY, JSON.stringify({ schemaVersion: 3, state }));
		storage.failRemove = true;
		expect(clearSavedGame(storage)).toBe("quarantined");
		expect(readSavedGame(storage)).toEqual({ status: "empty" });
		expect(storage.values.get(SAVE_KEY)).not.toBe(JSON.stringify({ schemaVersion: 3, state }));
	});

	it("contains storage failures and persists mute independently", () => {
		const storage = new MemoryStorage();
		const state = createGame(2, undefined, () => 0.5);
		storage.failGet = true;
		expect(readSavedGame(storage)).toEqual({ status: "read-failed" });
		storage.failGet = false;
		storage.failSet = true;
		expect(writeSavedGame(storage, state)).toBe(false);
		expect(writeMutedPreference(storage, true)).toBe(false);
		storage.failSet = false;
		expect(writeMutedPreference(storage, true)).toBe(true);
		expect(storage.values.get(MUTE_KEY)).toBe("true");
		expect(readMutedPreference(storage)).toBe(true);
		expect(clearSavedGame(storage)).toBe("cleared");
		storage.failRemove = true;
		expect(clearSavedGame(storage)).toBe("quarantined");
	});

	it("reports a failed clear when neither removal nor quarantine can be written", () => {
		const storage = new MemoryStorage();
		const state = createGame(2, undefined, () => 0.5);
		storage.values.set(SAVE_KEY, JSON.stringify({ schemaVersion: 3, state }));
		storage.failRemove = true;
		storage.failSet = true;
		expect(clearSavedGame(storage)).toBe("failed");
		expect(readSavedGame(storage).status).toBe("loaded");
	});
});
