/**
 * Shared localStorage access for view-layer stores. Two narrow shapes:
 * preference stores only read/write, while persistence also removes keys.
 * `defaultStorage()` returns null (never throws) when storage is absent
 * or blocked, so callers can treat "no storage" as a normal state.
 */
export type ReadWriteStorage = Pick<Storage, "getItem" | "setItem">;
export type FullStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function defaultStorage(): FullStorage | null {
	try {
		return typeof localStorage === "undefined" ? null : localStorage;
	} catch {
		return null;
	}
}
