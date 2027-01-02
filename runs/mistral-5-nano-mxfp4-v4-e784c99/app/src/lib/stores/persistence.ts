import { type ParsedSave, parseSaveWithMigration, serializeSave } from "$lib/engine/save";
import type { GameState } from "$lib/engine/types";

export const SAVE_KEY = "space-monopoly.save";
export const DISPATCH_KEY = "space-monopoly.dispatch";
export const MUTE_KEY = "space-monopoly.muted";
const CLEARED_SAVE_MARKER = "space-monopoly.save.cleared";

export interface SaveStorage {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
}

export type SaveClearStatus = "cleared" | "quarantined" | "failed";

/**
 * `invalid` means an invalid payload was removed successfully. `quarantine-failed`
 * means removal also failed and the original payload is still present. `read-failed`
 * means `getItem` itself failed. A failed legacy rewrite returns the valid state with
 * `migration-failed` and leaves the legacy payload in place for a later retry.
 */
export type SavedGameRead =
	| { status: "empty" }
	| { status: "loaded"; state: GameState }
	| { status: "migrated"; state: GameState }
	| { status: "migration-failed"; state: GameState }
	| { status: "invalid" }
	| { status: "quarantine-failed" }
	| { status: "read-failed" };

export function browserStorage(): SaveStorage | null {
	try {
		return window.localStorage;
	} catch {
		return null;
	}
}

function quarantineInvalid(storage: SaveStorage): SavedGameRead {
	try {
		storage.removeItem(SAVE_KEY);
		return { status: "invalid" };
	} catch {
		return { status: "quarantine-failed" };
	}
}

/** Read and quarantine at the storage boundary; migrated saves are written as v3 immediately. */
export function readSavedGame(storage: SaveStorage): SavedGameRead {
	let raw: string | null;
	try {
		raw = storage.getItem(SAVE_KEY);
	} catch {
		return { status: "read-failed" };
	}
	if (raw === null || raw === CLEARED_SAVE_MARKER) return { status: "empty" };

	let parsed: ParsedSave;
	try {
		parsed = parseSaveWithMigration(JSON.parse(raw) as unknown);
	} catch {
		return quarantineInvalid(storage);
	}
	if (!parsed.migrated) return { status: "loaded", state: parsed.state };
	if (!writeSavedGame(storage, parsed.state))
		return { status: "migration-failed", state: parsed.state };
	return { status: "migrated", state: parsed.state };
}

export function writeSavedGame(storage: SaveStorage, state: GameState): boolean {
	try {
		storage.setItem(SAVE_KEY, serializeSave(state));
		return true;
	} catch {
		return false;
	}
}

export function clearSavedGame(storage: SaveStorage): SaveClearStatus {
	try {
		storage.removeItem(SAVE_KEY);
		return "cleared";
	} catch {
		// Quarantine the old payload when possible. If both operations fail,
		// callers must preserve the current mission instead of resetting.
		try {
			storage.setItem(SAVE_KEY, CLEARED_SAVE_MARKER);
			return "quarantined";
		} catch {
			return "failed";
		}
	}
}

/** Dispatch is view telemetry, but it must survive the same mission reload as the game. */
export function readDispatch(storage: SaveStorage): string[] {
	try {
		const raw = storage.getItem(DISPATCH_KEY);
		if (raw === null) return [];
		const parsed: unknown = JSON.parse(raw);
		if (!Array.isArray(parsed) || !parsed.every((entry) => typeof entry === "string")) return [];
		return parsed.slice(-12);
	} catch {
		return [];
	}
}

export function writeDispatch(storage: SaveStorage, entries: readonly string[]): boolean {
	try {
		storage.setItem(DISPATCH_KEY, JSON.stringify(entries.slice(-12)));
		return true;
	} catch {
		return false;
	}
}

export function clearDispatch(storage: SaveStorage): boolean {
	try {
		storage.removeItem(DISPATCH_KEY);
		return true;
	} catch {
		return false;
	}
}

export function readMutedPreference(storage: SaveStorage): boolean {
	try {
		return storage.getItem(MUTE_KEY) === "true";
	} catch {
		return false;
	}
}

export function writeMutedPreference(storage: SaveStorage, muted: boolean): boolean {
	try {
		storage.setItem(MUTE_KEY, muted ? "true" : "false");
		return true;
	} catch {
		return false;
	}
}
