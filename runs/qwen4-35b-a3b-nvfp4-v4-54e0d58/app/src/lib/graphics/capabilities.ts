import type { GraphicsMode } from "$lib/stores/persistence";

/**
 * Device-capability probe for the Enhanced-Visuals default. Pure view-layer
 * detection — no engine imports. Every global is typeof-guarded so the
 * module stays safe during Node-side prerender (`ssr = false` layouts still
 * evaluate modules in Node) and in SSR-less workers.
 */

export interface GraphicsCapabilities {
	/** A WebGL context can be created (rough proxy for "not a potato"). */
	readonly webgl: boolean;
	/** `navigator.hardwareConcurrency`, 1 when unavailable. */
	readonly cores: number;
	/** OS-level `prefers-reduced-motion: reduce` at probe time. */
	readonly reduceMotion: boolean;
}

/** Minimum cores before the animated backdrop is considered affordable. */
export const MIN_CORES_FOR_ENHANCED = 4;

export function detectCapabilities(): GraphicsCapabilities {
	return {
		webgl: probeWebGL(),
		cores: probeCores(),
		reduceMotion: prefersReducedMotion(),
	};
}

function probeWebGL(): boolean {
	if (typeof document === "undefined") return false;
	try {
		const canvas = document.createElement("canvas");
		const gl = canvas.getContext("webgl") ?? canvas.getContext("experimental-webgl");
		return gl !== null && gl !== undefined;
	} catch {
		// Some browsers throw on getContext in hardened contexts.
		return false;
	}
}

function probeCores(): number {
	if (
		typeof navigator !== "undefined" &&
		typeof navigator.hardwareConcurrency === "number" &&
		navigator.hardwareConcurrency > 0
	) {
		return navigator.hardwareConcurrency;
	}
	return 1;
}

export function prefersReducedMotion(): boolean {
	if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
		return false;
	}
	return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Sensible default when the player has no persisted preference:
 * Enhanced only on a capable, motion-OK device; otherwise Classic.
 */
export function defaultMode(): GraphicsMode {
	const caps = detectCapabilities();
	return caps.webgl && caps.cores >= MIN_CORES_FOR_ENHANCED && !caps.reduceMotion
		? "enhanced"
		: "classic";
}
