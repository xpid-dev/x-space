/**
 * Graphics Mode preference (Svelte 5 runes store).
 * Persists the user's Classic HUD / Enhanced Visuals choice in localStorage
 * and picks a capability-based default on first run. Heavy animations must
 * additionally pass `enhancedGraphicsEnabled()`, which stays false while the
 * user prefers reduced motion — regardless of the stored mode.
 */

import { evaluateDefaultMode, type GraphicsMode } from "$lib/graphics/capabilities";

const GRAPHICS_KEY = "space-monopoly:graphics";

export type { GraphicsMode };

/** Read a stored mode; returns null when unset or corrupt. */
function readStoredMode(): GraphicsMode | null {
	try {
		const value = window.localStorage.getItem(GRAPHICS_KEY);
		return value === "classic" || value === "enhanced" ? value : null;
	} catch {
		return null;
	}
}

function writeStoredMode(mode: GraphicsMode): void {
	try {
		window.localStorage.setItem(GRAPHICS_KEY, mode);
	} catch {
		// Storage unavailable — the in-memory preference still applies.
	}
}

/** Probe WebGL support without keeping the context alive. */
function hasWebGL(): boolean {
	try {
		const canvas = document.createElement("canvas");
		const gl = canvas.getContext("webgl") ?? canvas.getContext("experimental-webgl");
		return gl !== null;
	} catch {
		return false;
	}
}

function hasCanvas2D(): boolean {
	try {
		return document.createElement("canvas").getContext("2d") !== null;
	} catch {
		return false;
	}
}

/** Current value of the `prefers-reduced-motion: reduce` media query. */
function readReducedMotion(): boolean {
	try {
		return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	} catch {
		return false;
	}
}

const reducedMotionQuery =
	typeof window !== "undefined" ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;

/** Resolve the effective environment for default-mode evaluation. */
function detectCapabilityEnv() {
	return {
		prefersReducedMotion: readReducedMotion(),
		hardwareConcurrency:
			typeof navigator !== "undefined" && Number.isFinite(navigator.hardwareConcurrency)
				? navigator.hardwareConcurrency
				: null,
		webgl: hasWebGL(),
		canvas: hasCanvas2D(),
	};
}

const stored = typeof window !== "undefined" ? readStoredMode() : null;
let mode = $state<GraphicsMode>(stored ?? evaluateDefaultMode(detectCapabilityEnv()));
let reducedMotion = $state(reducedMotionQuery?.matches ?? false);

// Track runtime changes to the motion preference (e.g. OS toggled mid-session).
reducedMotionQuery?.addEventListener("change", (event) => {
	reducedMotion = event.matches;
});

/** The active Graphics Mode (persisted across reloads). */
export function graphicsMode(): GraphicsMode {
	return mode;
}

/** Set the Graphics Mode explicitly and persist the choice. */
export function setGraphicsMode(next: GraphicsMode): void {
	mode = next;
	writeStoredMode(next);
}

/** Flip between Classic HUD and Enhanced Visuals. */
export function toggleGraphicsMode(): void {
	setGraphicsMode(mode === "enhanced" ? "classic" : "enhanced");
}

/** True while the user prefers reduced motion. */
export function reducedMotionPreference(): boolean {
	return reducedMotion;
}

/**
 * True when the Enhanced Visuals layer (animated backdrop, ship stepping and
 * special effects) may run: the mode is Enhanced AND the user has not asked
 * for reduced motion.
 */
export function enhancedGraphicsEnabled(): boolean {
	return mode === "enhanced" && !reducedMotion;
}

/** The mode value persisted under the storage key (for tests/debug). */
export const GRAPHICS_STORAGE_KEY = GRAPHICS_KEY;
