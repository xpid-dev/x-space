/**
 * Persistence + boot resolution for the Graphics Mode preference (M5).
 * Mirrors `persistence.ts` discipline: every localStorage access is guarded,
 * failures are silent, and corrupt values fall back to the capability verdict
 * instead of crashing. View-layer infrastructure — the engine stays pure.
 */

import { type GraphicsMode, probeEnvironment, recommendMode } from "$lib/graphics/capabilities";

export const GRAPHICS_KEY = "xspace:graphics";

function storage(): Storage | null {
	try {
		return typeof localStorage === "undefined" ? null : localStorage;
	} catch {
		return null; // Privacy modes can throw on access itself.
	}
}

/** The stored preference, or `null` when absent/corrupt (→ capability default). */
export function readStoredMode(): GraphicsMode | null {
	const store = storage();
	if (!store) return null;
	try {
		const raw = store.getItem(GRAPHICS_KEY);
		return raw === "classic" || raw === "enhanced" ? raw : null;
	} catch {
		return null;
	}
}

/** Mirror an explicit choice; private-mode failures stay session-only. */
export function writeStoredMode(mode: GraphicsMode): void {
	try {
		storage()?.setItem(GRAPHICS_KEY, mode);
	} catch {
		// Nothing sensible to do — the toggle still works for this session.
	}
}

/**
 * Boot default: an explicit stored preference always wins; otherwise the
 * capability probe picks a sensible default (reduced motion → Classic, etc).
 */
export function resolveInitialMode(): GraphicsMode {
	return readStoredMode() ?? recommendMode(probeEnvironment());
}
