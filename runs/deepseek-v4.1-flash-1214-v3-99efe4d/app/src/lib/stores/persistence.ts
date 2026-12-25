import { parseSave, SAVE_SCHEMA_VERSION, type SavePayload } from "./saveSchema";

export { LOG_LIMIT, parseSave, SAVE_SCHEMA_VERSION, type SavePayload } from "./saveSchema";

export const SAVE_KEY = "x-space:save";

export interface StorageLike {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
}

export function serializeSave(payload: SavePayload): string {
	return JSON.stringify(payload);
}

function defaultStorage(): StorageLike | null {
	if (typeof localStorage === "undefined") return null;
	return localStorage;
}

export function loadSave(storage: StorageLike | null = defaultStorage()): SavePayload | null {
	if (!storage) return null;
	let raw: string | null;
	try {
		raw = storage.getItem(SAVE_KEY);
	} catch {
		return null;
	}
	if (raw === null) return null;
	const payload = parseSave(raw);
	if (!payload) {
		clearSave(storage);
		return null;
	}
	return payload;
}

export function writeSave(
	payload: SavePayload,
	storage: StorageLike | null = defaultStorage(),
): boolean {
	if (!storage) return false;
	try {
		storage.setItem(SAVE_KEY, serializeSave(payload));
		return true;
	} catch {
		return false;
	}
}

export function clearSave(storage: StorageLike | null = defaultStorage()): void {
	if (!storage) return;
	try {
		storage.removeItem(SAVE_KEY);
	} catch {
		// Private mode / quota failures are intentionally silent.
	}
}

export function createSavePayload(
	state: SavePayload["state"],
	lastConfig: SavePayload["lastConfig"],
	log: SavePayload["log"],
	savedAt = Date.now(),
): SavePayload {
	return { schemaVersion: SAVE_SCHEMA_VERSION, savedAt, state, lastConfig, log };
}
