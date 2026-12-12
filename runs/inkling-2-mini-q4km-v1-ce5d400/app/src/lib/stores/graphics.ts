/**
 * Enhanced Graphics capability detection & persistence.
 *
 * Pure, fail-silent helpers shared by the graphics store and the UI.
 * `window` / `document` / `navigator` references are guarded so this module
 * is importable in SSR and headless unit tests.
 *
 * - `prefersReducedMotion` is read from `matchMedia`.
 * - `hardwareConcurrency` is read from `navigator`.
 * - WebGL support is probed with a detached canvas.
 *
 * The persisted Graphics Mode always wins; when nothing is persisted the
 * default is `Enhanced Visuals` only on capable devices (reduced motion is
 * never a hint for heavy animation — it always defaults to Classic HUD).
 */

export type GraphicsMode = "classic" | "enhanced";

export const GRAPHICS_MODE_KEY = "space-monopoly-graphics";

/** Processes below this are treated as low-power devices → Classic HUD. */
export const ENHANCED_MIN_CPU = 4;

export interface GraphicCapabilities {
	prefersReducedMotion: boolean;
	hardwareConcurrency: number;
	webgl: boolean;
}

export interface StorageLike {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
}

/* ------------------------------------------------------------------ */
/* Pure detection helpers                                              */
/* ------------------------------------------------------------------ */

/** True when the user prefers reduced motion. False in SSR/tests. */
export function readPrefersReducedMotion(): boolean {
	try {
		if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
		return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	} catch {
		return false;
	}
}

/** True when WebGL can be created. False in SSR/tests. */
export function detectWebGL(): boolean {
	try {
		if (typeof document === "undefined") return false;
		const canvas = document.createElement("canvas");
		return !!(
			canvas.getContext("webgl2") ??
			canvas.getContext("webgl") ??
			canvas.getContext("experimental-webgl")
		);
	} catch {
		return false;
	}
}

/** Read the real browser capabilities (never throws). */
export function readGraphicCapabilities(): GraphicCapabilities {
	return {
		prefersReducedMotion: readPrefersReducedMotion(),
		hardwareConcurrency:
			typeof navigator !== "undefined" && typeof navigator.hardwareConcurrency === "number"
				? navigator.hardwareConcurrency
				: 0,
		webgl: detectWebGL(),
	};
}

/** The default mode for a device — pure and unit-testable. */
export function shouldDefaultToEnhanced(capabilities: GraphicCapabilities): boolean {
	if (capabilities.prefersReducedMotion) return false;
	if (capabilities.hardwareConcurrency < ENHANCED_MIN_CPU) return false;
	if (!capabilities.webgl) return false;
	return true;
}

/** Resolve the effective Graphics Mode (a stored choice always wins). */
export function resolveGraphicsMode(
	capabilities: GraphicCapabilities,
	stored: GraphicsMode | null,
): GraphicsMode {
	if (stored === "enhanced" || stored === "classic") return stored;
	return shouldDefaultToEnhanced(capabilities) ? "enhanced" : "classic";
}

/* ------------------------------------------------------------------ */
/* Persistence (fail-silent)                                           */
/* ------------------------------------------------------------------ */

function defaultStorage(): StorageLike | null {
	try {
		if (typeof localStorage === "undefined") return null;
		return localStorage;
	} catch {
		return null;
	}
}

export function loadStoredGraphicsMode(storage?: StorageLike | null): GraphicsMode | null {
	try {
		const store = storage ?? defaultStorage();
		if (!store) return null;
		const raw = store.getItem(GRAPHICS_MODE_KEY);
		return raw === "enhanced" || raw === "classic" ? raw : null;
	} catch {
		return null;
	}
}

export function persistGraphicsMode(mode: GraphicsMode, storage?: StorageLike | null): void {
	try {
		const store = storage ?? defaultStorage();
		store?.setItem(GRAPHICS_MODE_KEY, mode);
	} catch {
		// Ignore — the preference simply is not persisted.
	}
}

/** The effective Graphics Mode with real browser caps (never throws). */
export function readGraphicsMode(): GraphicsMode {
	return resolveGraphicsMode(readGraphicCapabilities(), loadStoredGraphicsMode());
}
