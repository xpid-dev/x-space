import { readKey, removeKey, type StorageLike, writeKey } from "./storage";

export const SAVE_BACKUP_KEY = "space-monopoly.game.backup";

export function writeSaveBackup(storage: StorageLike, raw: string): boolean {
	return writeKey(storage, SAVE_BACKUP_KEY, raw);
}

export function readSaveBackup(storage: StorageLike): string | null {
	return readKey(storage, SAVE_BACKUP_KEY);
}

export function removeSaveBackup(storage: StorageLike): boolean {
	return removeKey(storage, SAVE_BACKUP_KEY);
}
