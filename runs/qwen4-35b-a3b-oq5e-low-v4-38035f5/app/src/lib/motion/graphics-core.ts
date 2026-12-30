/**
 * Pure graphics-capability detection (M5, docs/6-milestone-graphics.md §1).
 *
 * Kept rune-free so Vitest (node, no DOM) can exercise the full matrix; the
 * reactive store lives in ./graphics.svelte.ts and re-exports this API.
 */

import { type GraphicsMode, loadGraphics } from "$lib/stores/persistence";

export type { GraphicsMode };

export const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/** Enhancement floor: weak CPUs keep the crisp Classic HUD even with WebGL. */
const MIN_CORES_FOR_ENHANCED = 4;

/** Injected capability snapshot — pure and unit-testable (no DOM at call site). */
export interface GraphicsEnvironment {
	readonly reducedMotion: boolean;
	readonly hardwareConcurrency: number | undefined;
	readonly webgl: boolean;
}

/**
 * Sensible default: reduced motion always Classic; otherwise Enhanced requires
 * ≥ MIN_CORES_FOR_ENHANCED logical cores (unknown cores are treated as capable)
 * AND a working WebGL context.
 */
export function detectDefault(env: GraphicsEnvironment): GraphicsMode {
	if (env.reducedMotion) {
		return "classic";
	}
	const coresCapable =
		env.hardwareConcurrency === undefined || env.hardwareConcurrency >= MIN_CORES_FOR_ENHANCED;
	return coresCapable && env.webgl ? "enhanced" : "classic";
}

/**
 * Probe a WebGL context and immediately release it (loseContext hygiene —
 * repeated detection must not leak GL contexts). SSR-guarded; never throws.
 */
export function probeWebGL(): boolean {
	if (typeof document === "undefined") {
		return false;
	}
	try {
		const canvas = document.createElement("canvas");
		const gl = canvas.getContext("webgl");
		if (gl === null) {
			return false;
		}
		gl.getExtension("WEBGL_lose_context")?.loseContext();
		return true;
	} catch {
		return false;
	}
}

/** Snapshot the live environment (SSR-safe: server degrades to Classic). */
export function readGraphicsEnvironment(): GraphicsEnvironment {
	if (typeof window === "undefined") {
		return { reducedMotion: false, hardwareConcurrency: undefined, webgl: false };
	}
	return {
		reducedMotion: window.matchMedia(REDUCED_MOTION_QUERY).matches,
		hardwareConcurrency:
			typeof navigator !== "undefined" && Number.isFinite(navigator.hardwareConcurrency)
				? navigator.hardwareConcurrency
				: undefined,
		webgl: probeWebGL(),
	};
}

/** Resolve the boot mode: stored preference wins, else capability detection. */
export function resolveInitialMode(): GraphicsMode {
	const stored = loadGraphics();
	return stored ?? detectDefault(readGraphicsEnvironment());
}
