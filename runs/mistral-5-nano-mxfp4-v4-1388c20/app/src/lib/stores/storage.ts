export interface StorageLike {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
}

export function storageOrNull(storage?: StorageLike): StorageLike | null {
	if (storage) return storage;
	try {
		return typeof window === "undefined" ? null : window.localStorage;
	} catch {
		return null;
	}
}

export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readKey(target: StorageLike, key: string): string | null {
	try {
		return target.getItem(key);
	} catch {
		return null;
	}
}

export function writeKey(target: StorageLike, key: string, value: string): boolean {
	let failed = false;
	try {
		target.setItem(key, value);
	} catch {
		failed = true;
	}
	try {
		return !failed && target.getItem(key) === value;
	} catch {
		return false;
	}
}

export function removeKey(target: StorageLike, key: string): boolean {
	let failed = false;
	try {
		target.removeItem(key);
	} catch {
		failed = true;
	}
	try {
		return !failed && target.getItem(key) === null;
	} catch {
		return false;
	}
}
