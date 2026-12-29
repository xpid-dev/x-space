import { describe, expect, it } from "vitest";
import { createGame, rollDiceAndMove } from "$lib/engine/game";
import type { ControllerSession } from "./persistence";
import { loadGame, SAVE_INVALID_KEY, SAVE_KEY, type StorageLike, saveGame } from "./persistence";
import { SAVE_BACKUP_KEY } from "./save-backup";

class MemoryStorage implements StorageLike {
	readonly values = new Map<string, string>();

	getItem(key: string): string | null {
		return this.values.get(key) ?? null;
	}

	setItem(key: string, value: string): void {
		this.values.set(key, value);
	}

	removeItem(key: string): void {
		this.values.delete(key);
	}
}

const previousSession = {
	activity: ["before"],
	dice: { queue: [[1, 1]], strict: true },
	cards: ["hull-repair"],
} as const satisfies ControllerSession;
const nextSession = {
	activity: ["after"],
	dice: { queue: [], strict: false },
	cards: [],
} as const satisfies ControllerSession;

function rawEnvelope(state: ReturnType<typeof createGame>, session: ControllerSession): string {
	return JSON.stringify({ schemaVersion: 1, state, session });
}

function writeRaw(storage: MemoryStorage, key: string, value: string): void {
	MemoryStorage.prototype.setItem.call(storage, key, value);
}

function blockSaveWrites(storage: MemoryStorage): void {
	storage.setItem = (key, value) => {
		if (key === SAVE_KEY) throw new Error("save write blocked");
		MemoryStorage.prototype.setItem.call(storage, key, value);
	};
}

describe("persistence recovery regressions", () => {
	it("preserves an unchanged valid save when backup writes fail", () => {
		for (const failure of ["throws", "drops"] as const) {
			const storage = new MemoryStorage();
			const previous = createGame(2);
			expect(saveGame(previous, previousSession, storage)).toBe(true);
			const previousRaw = storage.getItem(SAVE_KEY);
			const next = rollDiceAndMove(previous, [2, 2]);
			storage.setItem = (key, value) => {
				if (key === SAVE_BACKUP_KEY) {
					if (failure === "throws") throw new Error("backup write blocked");
					return;
				}
				MemoryStorage.prototype.setItem.call(storage, key, value);
			};

			expect(saveGame(next, nextSession, storage)).toBe(false);
			expect(storage.getItem(SAVE_KEY)).toBe(previousRaw);
			expect(storage.getItem(SAVE_BACKUP_KEY)).toBeNull();
			const loaded = loadGame(storage);
			expect(loaded.status).toBe("ready");
			if (loaded.status === "ready") {
				expect(loaded.save.state).toEqual(previous);
				expect(loaded.save.session).toEqual(previousSession);
			}
		}
	});

	it("does not rotate a mismatched backup during rollback", () => {
		const storage = new MemoryStorage();
		const previous = createGame(2);
		expect(saveGame(previous, previousSession, storage)).toBe(true);
		const previousRaw = storage.getItem(SAVE_KEY) as string;
		const next = rollDiceAndMove(previous, [2, 2]);
		writeRaw(storage, SAVE_KEY, rawEnvelope(next, nextSession));
		writeRaw(storage, SAVE_BACKUP_KEY, previousRaw);
		storage.setItem = (key, value) => {
			if (key !== SAVE_KEY) MemoryStorage.prototype.setItem.call(storage, key, value);
		};
		expect(saveGame(previous, previousSession, storage)).toBe(false);
		expect(loadGame(storage)).toEqual({ status: "invalid", reason: "corrupt" });
		expect(storage.getItem(SAVE_BACKUP_KEY)).toBe(previousRaw);
		expect(storage.getItem(SAVE_INVALID_KEY)).toBe("1");
		storage.setItem = MemoryStorage.prototype.setItem;
		const recovered = loadGame(storage);
		expect(recovered.status).toBe("ready");
		if (recovered.status === "ready") expect(recovered.save.state).toEqual(previous);
	});

	it("fails closed when marker cleanup and rollback writes are dropped", () => {
		const storage = new MemoryStorage();
		const previous = createGame(2);
		expect(saveGame(previous, previousSession, storage)).toBe(true);
		const previousRaw = storage.getItem(SAVE_KEY) as string;
		const next = rollDiceAndMove(previous, [2, 2]);
		writeRaw(storage, SAVE_KEY, rawEnvelope(next, nextSession));
		writeRaw(storage, SAVE_BACKUP_KEY, previousRaw);
		writeRaw(storage, SAVE_INVALID_KEY, "1");
		let saveWrites = 0;
		storage.setItem = (key, value) => {
			if (key === SAVE_KEY) {
				saveWrites += 1;
				if (saveWrites === 1) MemoryStorage.prototype.setItem.call(storage, key, value);
				return;
			}
			if (key !== SAVE_INVALID_KEY) MemoryStorage.prototype.setItem.call(storage, key, value);
		};
		storage.removeItem = (key) => {
			MemoryStorage.prototype.removeItem.call(storage, key);
			if (key === SAVE_INVALID_KEY) throw new Error("marker cleanup failed after removal");
		};
		expect(saveGame(next, nextSession, storage)).toBe(false);
		expect(storage.getItem(SAVE_INVALID_KEY)).toBeNull();
		expect(loadGame(storage)).toEqual({ status: "invalid", reason: "corrupt" });
		expect(storage.getItem(SAVE_KEY)).not.toBe(previousRaw);
		storage.setItem = MemoryStorage.prototype.setItem;
		storage.removeItem = MemoryStorage.prototype.removeItem;
		const recovered = loadGame(storage);
		expect(recovered.status).toBe("ready");
		if (recovered.status === "ready") expect(recovered.save.state).toEqual(previous);
	});

	it("keeps discarded saves invalid when removals are silently dropped", () => {
		const storage = new MemoryStorage();
		const state = createGame(2);
		expect(saveGame(state, undefined, storage)).toBe(true);
		const raw = storage.getItem(SAVE_KEY) as string;
		writeRaw(storage, SAVE_BACKUP_KEY, raw);
		writeRaw(storage, SAVE_INVALID_KEY, "discard");
		storage.removeItem = (key) => {
			if (key !== SAVE_INVALID_KEY) return;
			MemoryStorage.prototype.removeItem.call(storage, key);
		};
		for (let load = 0; load < 2; load += 1) {
			expect(loadGame(storage)).toEqual({ status: "invalid", reason: "corrupt" });
			expect(storage.getItem(SAVE_KEY)).toBe(raw);
			expect(storage.getItem(SAVE_INVALID_KEY)).toBe("discard");
		}
		storage.removeItem = MemoryStorage.prototype.removeItem;
		expect(loadGame(storage)).toEqual({ status: "invalid", reason: "corrupt" });
		expect(storage.getItem(SAVE_KEY)).toBeNull();
		expect(loadGame(storage)).toEqual({ status: "empty" });
	});

	it("retains a valid backup and invalid marker when restore writes stay blocked", () => {
		const storage = new MemoryStorage();
		const previous = createGame(2);
		expect(saveGame(previous, previousSession, storage)).toBe(true);
		const previousRaw = storage.getItem(SAVE_KEY);
		expect(previousRaw).not.toBeNull();
		const next = rollDiceAndMove(previous, [2, 2]);
		writeRaw(storage, SAVE_KEY, rawEnvelope(next, nextSession));
		writeRaw(storage, SAVE_BACKUP_KEY, previousRaw as string);
		writeRaw(storage, SAVE_INVALID_KEY, "1");
		blockSaveWrites(storage);

		for (let load = 0; load < 2; load += 1) {
			expect(loadGame(storage)).toEqual({ status: "invalid", reason: "corrupt" });
			expect(storage.getItem(SAVE_BACKUP_KEY)).toBe(previousRaw);
			expect(storage.getItem(SAVE_INVALID_KEY)).toBe("1");
		}
	});

	it("does not expose a mutating failed autosave after rollback writes become blocked", () => {
		const storage = new MemoryStorage();
		const previous = createGame(2);
		expect(saveGame(previous, previousSession, storage)).toBe(true);
		const previousRaw = storage.getItem(SAVE_KEY) as string;
		const next = rollDiceAndMove(previous, [2, 2]);
		writeRaw(storage, SAVE_BACKUP_KEY, previousRaw);
		writeRaw(storage, SAVE_INVALID_KEY, "1");
		let firstSaveWrite = true;
		storage.setItem = (key, value) => {
			if (key === SAVE_KEY) {
				if (firstSaveWrite) {
					firstSaveWrite = false;
					MemoryStorage.prototype.setItem.call(storage, key, value);
					throw new Error("write failed after mutation");
				}
				throw new Error("rollback write blocked");
			}
			MemoryStorage.prototype.setItem.call(storage, key, value);
		};

		expect(saveGame(next, nextSession, storage)).toBe(false);
		for (let load = 0; load < 2; load += 1) {
			expect(loadGame(storage)).toEqual({ status: "invalid", reason: "corrupt" });
			expect(storage.getItem(SAVE_BACKUP_KEY)).toBe(previousRaw);
			expect(storage.getItem(SAVE_INVALID_KEY)).toBe("1");
		}

		storage.setItem = MemoryStorage.prototype.setItem;
		const recovered = loadGame(storage);
		expect(recovered.status).toBe("ready");
		if (recovered.status === "ready") {
			expect(recovered.save.state).toEqual(previous);
			expect(recovered.save.session).toEqual(previousSession);
		}
	});

	it("does not expose a silently dropped save write", () => {
		const storage = new MemoryStorage();
		const previous = createGame(2);
		expect(saveGame(previous, previousSession, storage)).toBe(true);
		const previousRaw = storage.getItem(SAVE_KEY) as string;
		const next = rollDiceAndMove(previous, [2, 2]);
		const nextRaw = rawEnvelope(next, nextSession);
		writeRaw(storage, SAVE_KEY, nextRaw);
		writeRaw(storage, SAVE_BACKUP_KEY, previousRaw);
		writeRaw(storage, SAVE_INVALID_KEY, "1");
		storage.setItem = (key, value) => {
			if (key !== SAVE_KEY) MemoryStorage.prototype.setItem.call(storage, key, value);
		};
		expect(saveGame(next, nextSession, storage)).toBe(false);
		expect(loadGame(storage)).toEqual({ status: "invalid", reason: "corrupt" });
		expect(storage.getItem(SAVE_KEY)).toBe(nextRaw);
		expect(storage.getItem(SAVE_BACKUP_KEY)).toBe(previousRaw);
		expect(storage.getItem(SAVE_INVALID_KEY)).toBe("1");
		storage.setItem = MemoryStorage.prototype.setItem;
		expect(loadGame(storage).status).toBe("ready");
	});

	it("recovers a truncated primary only when a valid backup exists", () => {
		const withBackup = new MemoryStorage();
		const previous = createGame(2);
		expect(saveGame(previous, previousSession, withBackup)).toBe(true);
		const previousRaw = withBackup.getItem(SAVE_KEY) as string;
		writeRaw(withBackup, SAVE_BACKUP_KEY, previousRaw);
		writeRaw(withBackup, SAVE_KEY, previousRaw.slice(0, 24));
		const recovered = loadGame(withBackup);
		expect(recovered.status).toBe("ready");
		if (recovered.status === "ready") expect(recovered.save.state).toEqual(previous);

		const withoutBackup = new MemoryStorage();
		writeRaw(withoutBackup, SAVE_KEY, previousRaw.slice(0, 24));
		expect(loadGame(withoutBackup)).toEqual({ status: "invalid", reason: "corrupt" });
		expect(withoutBackup.getItem(SAVE_KEY)).toBeNull();
	});

	it("retains recovery keys when a mutating rollback throws and later writes are blocked", () => {
		const storage = new MemoryStorage();
		const previous = createGame(2);
		expect(saveGame(previous, previousSession, storage)).toBe(true);
		const previousRaw = storage.getItem(SAVE_KEY) as string;
		const next = rollDiceAndMove(previous, [2, 2]);
		writeRaw(storage, SAVE_BACKUP_KEY, previousRaw);
		writeRaw(storage, SAVE_INVALID_KEY, "1");
		let saveWrites = 0;
		storage.setItem = (key, value) => {
			if (key === SAVE_KEY) {
				saveWrites += 1;
				if (saveWrites <= 2) {
					MemoryStorage.prototype.setItem.call(storage, key, value);
					throw new Error("write failed after mutation");
				}
				throw new Error("subsequent write blocked");
			}
			MemoryStorage.prototype.setItem.call(storage, key, value);
		};

		expect(saveGame(next, nextSession, storage)).toBe(false);
		for (let load = 0; load < 2; load += 1) {
			expect(loadGame(storage)).toEqual({ status: "invalid", reason: "corrupt" });
			expect(storage.getItem(SAVE_BACKUP_KEY)).toBe(previousRaw);
			expect(storage.getItem(SAVE_INVALID_KEY)).toBe("1");
		}
		storage.setItem = MemoryStorage.prototype.setItem;
		const recovered = loadGame(storage);
		expect(recovered.status).toBe("ready");
		if (recovered.status === "ready") {
			expect(recovered.save.state).toEqual(previous);
			expect(recovered.save.session).toEqual(previousSession);
		}
	});
});
