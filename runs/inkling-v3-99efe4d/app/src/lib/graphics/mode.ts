/**
 * Graphics Mode — the persisted `Classic HUD` vs `Enhanced Visuals` preference.
 *
 * Pure/store-boundary module: never touches the DOM directly; a `storage`
 * argument is accepted for tests. The mode is stored independently of the
 * match save — it is a presentation preference, never game state.
 *
 * Total validation, matching the save.ts pattern: any unreadable or
 * unrecognized value clears the key and returns null (the caller falls back
 * to the capability-derived default). Never throws.
 */

export type GraphicsMode = "classic" | "enhanced";

export const GRAPHICS_MODE_KEY = "space-monopoly:graphics-mode";

/**
 * The effective mode after the reduced-motion kill-switch.
 *
 * Single source of truth for the precedence rule — called by the store,
 * the components, and the E2E expectations, never re-implemented.
 * A persisted `enhanced` preference does NOT override the kill-switch.
 */
export function resolveEffectiveMode(mode: GraphicsMode, reducedMotion: boolean): GraphicsMode {
	return mode === "enhanced" && !reducedMotion ? "enhanced" : "classic";
}

export interface StorageLike {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
}

function defaultStorage(): StorageLike | undefined {
	try {
		const storage = globalThis.localStorage;
		return storage ?? undefined;
	} catch {
		return undefined;
	}
}

function isGraphicsMode(value: unknown): value is GraphicsMode {
	return value === "classic" || value === "enhanced";
}

/** Read the persisted mode. Clears the key on any failure — never throws. */
export function readGraphicsMode(storage?: StorageLike): GraphicsMode | null {
	const target = storage ?? defaultStorage();
	if (!target) return null;
	let raw: string | null;
	try {
		raw = target.getItem(GRAPHICS_MODE_KEY);
	} catch {
		return null;
	}
	if (raw === null) return null;
	if (isGraphicsMode(raw)) return raw;
	// Corrupt value — discard it, never partially honor it.
	try {
		target.removeItem(GRAPHICS_MODE_KEY);
	} catch {
		// Swallow — best-effort cleanup.
	}
	return null;
}

/** Write the mode. Never throws (quota/private-mode/unavailable → silent). */
export function writeGraphicsMode(mode: GraphicsMode, storage?: StorageLike): void {
	const target = storage ?? defaultStorage();
	if (!target) return;
	if (!isGraphicsMode(mode)) return;
	try {
		target.setItem(GRAPHICS_MODE_KEY, mode);
	} catch {
		// Swallow — persistence is best-effort.
	}
}
