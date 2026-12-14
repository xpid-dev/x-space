/**
 * Space Monopoly — persisted Graphics Mode.
 *
 * The Graphics Mode toggle is persisted to localStorage so the choice
 * survives reloads. The payload is intentionally minimal and validated
 * defensively — corrupt or hand-edited values collapse to "no stored mode"
 * (which falls back to capability detection) rather than crashing the app.
 *
 * Storage is injectable so the parse/read/write logic is fully unit-testable
 * without a DOM.
 */
import type { GraphicsMode } from "./detect";

export const GRAPHICS_KEY = "space-monopoly:graphics";

/** Minimal storage contract — satisfied by the browser's Storage. */
export interface ModeStorage {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
}

function defaultStorage(): ModeStorage | null {
	try {
		if (typeof window === "undefined" || !window.localStorage) return null;
		return window.localStorage;
	} catch {
		return null;
	}
}

/** Pure parse — null when the raw value is missing or unrecognized. */
export function parseGraphicsMode(raw: string | null): GraphicsMode | null {
	if (raw === "classic" || raw === "enhanced") return raw;
	return null;
}

/** Read the stored mode, or null when none is stored / it is invalid. */
export function readStoredGraphicsMode(
	store: ModeStorage | null = defaultStorage(),
): GraphicsMode | null {
	if (!store) return null;
	try {
		return parseGraphicsMode(store.getItem(GRAPHICS_KEY));
	} catch {
		return null;
	}
}

/** Persist the explicit choice (overwrites any older value). */
export function writeStoredGraphicsMode(
	mode: GraphicsMode,
	store: ModeStorage | null = defaultStorage(),
): void {
	if (!store) return;
	try {
		store.setItem(GRAPHICS_KEY, mode);
	} catch {
		// Private mode / quota — the toggle still works in-memory.
	}
}
