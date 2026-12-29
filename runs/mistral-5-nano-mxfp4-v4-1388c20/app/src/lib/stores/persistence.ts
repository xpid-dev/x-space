import { readSaveBackup, removeSaveBackup, SAVE_BACKUP_KEY } from "./save-backup";
import {
	SAVE_INVALID,
	SAVE_INVALID_DISCARD,
	SAVE_INVALID_KEY,
	SAVE_INVALID_RESTORED,
	SAVE_KEY,
} from "./save-keys";
import { isRecord, parseSave, saveNeedsMigration } from "./save-migration";
import { finishSave, markSaveInvalid, prepareSave, restorePreviousSave } from "./save-recovery";
import {
	type LoadResult,
	SAVE_SCHEMA_VERSION,
	type SaveEnvelope,
	type StorageLike,
} from "./save-types";
import { removeKey, storageOrNull, writeKey } from "./storage";

export { SAVE_INVALID_KEY, SAVE_KEY } from "./save-keys";
export { parseGameState, parseSave } from "./save-migration";
export { markSaveInvalid } from "./save-recovery";
export type { ControllerSession, LoadResult, SaveEnvelope, StorageLike } from "./save-types";
export { SAVE_SCHEMA_VERSION } from "./save-types";
export type { AiSpeed, SettingsInput, SettingsPatch, SettingsStorage } from "./settings";
export {
	type GameSettings,
	loadSettings,
	SETTINGS_KEY,
	saveSettings,
	updateSettings,
} from "./settings";

export function preserveInvalidSave(storage?: StorageLike): boolean {
	const target = storageOrNull(storage);
	return target ? markSaveInvalid(target) : false;
}

function discardRaw(target: StorageLike, reason: "corrupt" | "incompatible"): LoadResult {
	if (!removeKey(target, SAVE_KEY)) markSaveInvalid(target);
	return { status: "invalid", reason };
}

export function invalidateGame(storage?: StorageLike): boolean {
	const target = storageOrNull(storage);
	if (!target) return false;
	let backupRaw: string | null;
	try {
		backupRaw = target.getItem(SAVE_BACKUP_KEY);
	} catch {
		return false;
	}
	const marker = backupRaw === null ? SAVE_INVALID : SAVE_INVALID_DISCARD;
	if (!writeKey(target, SAVE_INVALID_KEY, marker)) return false;
	removeSaveBackup(target);
	removeKey(target, SAVE_KEY);
	try {
		return target.getItem(SAVE_INVALID_KEY) === marker;
	} catch {
		return false;
	}
}

function recoverInvalidSave(target: StorageLike): LoadResult {
	const backup = readSaveBackup(target);
	if (backup === null) return { status: "invalid", reason: "corrupt" };
	let save: SaveEnvelope;
	try {
		save = parseSave(JSON.parse(backup) as unknown);
	} catch {
		return { status: "invalid", reason: "corrupt" };
	}
	if (saveGame(save.state, save.session, target)) return { status: "ready", save };
	return { status: "invalid", reason: "corrupt" };
}

export function loadGame(storage?: StorageLike): LoadResult {
	const target = storageOrNull(storage);
	if (!target) return { status: "empty" };
	let invalidated: string | null;
	try {
		invalidated = target.getItem(SAVE_INVALID_KEY);
	} catch {
		return { status: "empty" };
	}
	if (invalidated === SAVE_INVALID_DISCARD) {
		const backupRemoved = removeSaveBackup(target);
		const saveRemoved = removeKey(target, SAVE_KEY);
		if (!backupRemoved || !saveRemoved) {
			writeKey(target, SAVE_INVALID_KEY, SAVE_INVALID_DISCARD);
			return { status: "invalid", reason: "corrupt" };
		}
		removeKey(target, SAVE_INVALID_KEY);
		return { status: "invalid", reason: "corrupt" };
	}
	if (invalidated === SAVE_INVALID_RESTORED) {
		if (!removeKey(target, SAVE_INVALID_KEY)) return { status: "invalid", reason: "corrupt" };
		removeSaveBackup(target);
		invalidated = null;
	} else if (invalidated !== null) {
		return recoverInvalidSave(target);
	}
	if (invalidated === null) {
		let backupRaw: string | null;
		let currentRaw: string | null;
		try {
			backupRaw = target.getItem(SAVE_BACKUP_KEY);
			currentRaw = target.getItem(SAVE_KEY);
		} catch {
			return { status: "invalid", reason: "corrupt" };
		}
		if (backupRaw !== null && currentRaw !== backupRaw) {
			if (!markSaveInvalid(target)) return { status: "invalid", reason: "corrupt" };
			return recoverInvalidSave(target);
		}
	}
	let raw: string | null;
	try {
		raw = target.getItem(SAVE_KEY);
	} catch {
		return { status: "empty" };
	}
	if (raw === null) return { status: "empty" };
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw) as unknown;
	} catch {
		return discardRaw(target, "corrupt");
	}
	if (!isRecord(parsed) || !("schemaVersion" in parsed)) return discardRaw(target, "corrupt");
	if (
		parsed.schemaVersion !== SAVE_SCHEMA_VERSION &&
		parsed.schemaVersion !== 1 &&
		parsed.schemaVersion !== 2
	) {
		return discardRaw(target, "incompatible");
	}
	let save: SaveEnvelope;
	try {
		save = parseSave(parsed);
	} catch {
		return discardRaw(target, "corrupt");
	}
	if (saveNeedsMigration(parsed)) {
		if (!saveGame(save.state, save.session, target)) {
			let current: string | null;
			try {
				current = target.getItem(SAVE_KEY);
			} catch {
				return { status: "invalid", reason: "corrupt" };
			}
			if (current !== raw) markSaveInvalid(target);
			return { status: "invalid", reason: "corrupt" };
		}
	} else {
		removeSaveBackup(target);
	}
	return { status: "ready", save };
}

export function saveGame(
	state: SaveEnvelope["state"],
	session?: SaveEnvelope["session"],
	storage?: StorageLike,
): boolean {
	const target = storageOrNull(storage);
	if (!target) return false;
	let previousRaw: string | null = null;
	let writeAttempted = false;
	try {
		previousRaw = target.getItem(SAVE_KEY);
		const invalidated = target.getItem(SAVE_INVALID_KEY);
		const backupRaw = target.getItem(SAVE_BACKUP_KEY);
		if (invalidated === SAVE_INVALID_DISCARD) return false;
		if (invalidated !== null) {
			if (backupRaw === null) return false;
			previousRaw = backupRaw;
		} else if (backupRaw !== null && previousRaw !== backupRaw) {
			previousRaw = backupRaw;
			if (!markSaveInvalid(target)) return false;
		}
		const envelope: SaveEnvelope = {
			schemaVersion: SAVE_SCHEMA_VERSION,
			state,
			...(session ? { session } : {}),
		};
		parseSave(envelope);
		if (previousRaw !== null) parseSave(JSON.parse(previousRaw) as unknown);
		if (!prepareSave(target, previousRaw)) {
			restorePreviousSave(target, previousRaw);
			return false;
		}
		writeAttempted = true;
		if (!writeKey(target, SAVE_KEY, JSON.stringify(envelope))) {
			const restored = restorePreviousSave(target, previousRaw);
			if (!restored) markSaveInvalid(target);
			return false;
		}
		if (!finishSave(target)) {
			const restored = restorePreviousSave(target, previousRaw);
			if (!restored) markSaveInvalid(target);
			return false;
		}
		return true;
	} catch {
		if (writeAttempted) {
			const restored = restorePreviousSave(target, previousRaw);
			if (!restored) markSaveInvalid(target);
		}
		return false;
	}
}

export function clearGame(storage?: StorageLike): void {
	const target = storageOrNull(storage);
	if (!target) return;
	const backupRemoved = removeSaveBackup(target);
	if (removeKey(target, SAVE_KEY) && backupRemoved) {
		removeKey(target, SAVE_INVALID_KEY);
		return;
	}
	try {
		target.setItem(SAVE_INVALID_KEY, backupRemoved ? SAVE_INVALID : SAVE_INVALID_DISCARD);
	} catch {
		// Storage is already unavailable; the next load will fail closed.
	}
}
