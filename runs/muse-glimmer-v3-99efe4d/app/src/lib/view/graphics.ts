/**
 * Graphics Mode capability detection and persistence (Milestone 5).
 *
 * Pure and injectable: callers probe the DOM (`window.matchMedia`,
 * `navigator.hardwareConcurrency`, a scratch `<canvas>`) and pass plain
 * values in, so the decision matrix and storage handling are unit-testable
 * without a browser. `GraphicsController` (graphics.svelte.ts) owns the
 * reactive state and the live `prefers-reduced-motion` listener.
 *
 * Decision (single source of truth):
 * - `prefers-reduced-motion` → always `classic`. This hard gate is applied
 *   both here and as a derived override in the controller, so a stored
 *   `enhanced` preference can never surface under reduced motion.
 * - No 2D canvas context, or fewer than 2 logical cores → `classic`.
 * - Otherwise → `enhanced`.
 *
 * WebGL is probed and reported for diagnostics, but it does *not* gate the
 * default: the enhanced layer is a 2D `<canvas>` renderer, so a WebGL-only
 * check would wrongly disable it on canvas-capable devices. (Deliberate
 * deviation from a literal "WebGL availability" reading of the spec.)
 *
 * Storage is isolated from the game save (`x-space:save:v1`): graphics
 * preference survives New Match / discard / Resume / reload, and corrupt
 * values fall back to the detected default instead of crashing.
 */

import type { StorageLike } from "$lib/stores/persistence";

export type GraphicsMode = "classic" | "enhanced";

export const GRAPHICS_KEY = "x-space:graphics:v1";

export interface CapabilityReport {
	reducedMotion: boolean;
	hardwareConcurrency: number | undefined;
	/** Whether a 2D canvas rendering context is available. */
	canvas2d: boolean;
	/** Whether a WebGL context is available (diagnostic only; see header). */
	webgl: boolean;
}

/** Minimum logical cores for the animated backdrop. */
export const MIN_CORES = 2;

export function decideDefaultMode(report: CapabilityReport): GraphicsMode {
	if (report.reducedMotion) return "classic";
	if (!report.canvas2d) return "classic";
	if ((report.hardwareConcurrency ?? 0) < MIN_CORES) return "classic";
	return "enhanced";
}

function isGraphicsMode(value: string | null): value is GraphicsMode {
	return value === "classic" || value === "enhanced";
}

/**
 * Resolve the persisted preference. `detected` should already be the
 * reduced-motion-aware default from `decideDefaultMode`; a valid stored
 * value wins, except under reduced motion where `classic` always wins.
 * Absent or corrupt storage yields `detected`; throwing storage never
 * crashes the caller.
 */
export function loadGraphicsMode(
	storage: StorageLike,
	detected: GraphicsMode,
	reducedMotion: boolean,
): GraphicsMode {
	if (reducedMotion) return "classic";
	let raw: string | null = null;
	try {
		raw = storage.getItem(GRAPHICS_KEY);
	} catch {
		return detected;
	}
	return isGraphicsMode(raw) ? raw : detected;
}

export function saveGraphicsMode(storage: StorageLike, mode: GraphicsMode): void {
	try {
		storage.setItem(GRAPHICS_KEY, mode);
	} catch {
		// Quota / private-mode failures must never break a turn.
	}
}

export interface CanvasProbeEnv {
	/**
	 * Returns a fresh canvas element, or null when unavailable. Must return
	 * a *new* element on every call: a canvas is bound to the first context
	 * mode requested from it, so reusing one element makes every later
	 * `getContext` for a different mode return null (HTML spec).
	 */
	createCanvas: () => { getContext: (kind: string) => unknown } | null;
}

/**
 * Probe one context mode on its own fresh canvas. A throwing or
 * null-returning factory, or a null context, counts as unsupported.
 */
function hasContext(env: CanvasProbeEnv, kind: string): boolean {
	try {
		const canvas = env.createCanvas();
		return canvas !== null && canvas.getContext(kind) !== null;
	} catch {
		return false;
	}
}

/**
 * Probe canvas support without touching the DOM directly. Each mode is
 * probed on a fresh canvas — see `CanvasProbeEnv`.
 */
export function probeCapabilities(
	env: { reducedMotion: boolean; hardwareConcurrency: number | undefined } & CanvasProbeEnv,
): CapabilityReport {
	return {
		reducedMotion: env.reducedMotion,
		hardwareConcurrency: env.hardwareConcurrency,
		canvas2d: hasContext(env, "2d"),
		webgl: hasContext(env, "webgl2") || hasContext(env, "webgl"),
	};
}
