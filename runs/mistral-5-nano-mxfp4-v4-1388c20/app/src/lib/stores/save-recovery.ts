import { removeSaveBackup, SAVE_BACKUP_KEY, writeSaveBackup } from "./save-backup";
import { SAVE_INVALID, SAVE_INVALID_KEY, SAVE_INVALID_RESTORED, SAVE_KEY } from "./save-keys";
import { removeKey, type StorageLike, writeKey } from "./storage";

export { writeKey } from "./storage";

export function markSaveInvalid(target: StorageLike): boolean {
	return writeKey(target, SAVE_INVALID_KEY, SAVE_INVALID);
}

export function prepareSave(target: StorageLike, previousRaw: string | null): boolean {
	if (previousRaw !== null && !writeSaveBackup(target, previousRaw)) return false;
	return writeKey(target, SAVE_INVALID_KEY, SAVE_INVALID);
}

function clearInvalidMarker(target: StorageLike): boolean {
	const markerCleared = removeKey(target, SAVE_INVALID_KEY);
	if (!markerCleared && !writeKey(target, SAVE_INVALID_KEY, SAVE_INVALID_RESTORED)) {
		markSaveInvalid(target);
		return false;
	}
	return true;
}

function isUnchangedSaveWithoutBackup(target: StorageLike, previousRaw: string): boolean {
	try {
		return target.getItem(SAVE_KEY) === previousRaw && target.getItem(SAVE_BACKUP_KEY) === null;
	} catch {
		return false;
	}
}

export function restorePreviousSave(target: StorageLike, previousRaw: string | null): boolean {
	if (previousRaw !== null && isUnchangedSaveWithoutBackup(target, previousRaw)) {
		return clearInvalidMarker(target);
	}
	const backupReady = previousRaw === null || writeSaveBackup(target, previousRaw);
	const saveReady =
		previousRaw === null ? removeKey(target, SAVE_KEY) : writeKey(target, SAVE_KEY, previousRaw);
	if (!saveReady || !backupReady) {
		if (previousRaw !== null) writeSaveBackup(target, previousRaw);
		markSaveInvalid(target);
		return false;
	}
	if (!clearInvalidMarker(target)) return false;
	if (!removeSaveBackup(target)) {
		markSaveInvalid(target);
		return false;
	}
	return true;
}

export function finishSave(target: StorageLike): boolean {
	if (!removeKey(target, SAVE_INVALID_KEY)) return false;
	return removeSaveBackup(target);
}
