/**
 * Device capability detection (Milestone 5) — the half of the Graphics Mode
 * decision that must stay pure and injectable. `recommendMode` is a plain
 * function over a probe result, so the default-picking policy is unit-testable
 * without a DOM; `probeEnvironment` is the guarded browser-facing half.
 */

/** The two presentation layers the app can run. */
export type GraphicsMode = "classic" | "enhanced";

export interface CapabilityProbe {
	/** `prefers-reduced-motion: reduce` is currently active. */
	readonly reducedMotion: boolean;
	/** `navigator.hardwareConcurrency`, or 0 when the browser hides it. */
	readonly cores: number;
	/** A WebGL context can be created (GPU compositing available). */
	readonly webgl: boolean;
	/** Canvas 2D works at all. */
	readonly canvas2d: boolean;
}

/**
 * Conservative, documented default: Enhanced Visuals only on clearly capable
 * hardware. Reduced motion always forces Classic, no canvas/WebGL forces
 * Classic, and a reported CPU below 4 threads forces Classic. A hidden core
 * count (0) is treated as "no evidence against" — every other signal passed.
 */
export function recommendMode(probe: CapabilityProbe): GraphicsMode {
	if (probe.reducedMotion) return "classic";
	if (!probe.canvas2d) return "classic";
	if (!probe.webgl) return "classic";
	if (probe.cores > 0 && probe.cores < 4) return "classic";
	return "enhanced";
}

function probeCanvas2d(): boolean {
	try {
		const canvas = document.createElement("canvas");
		return canvas.getContext("2d") !== null;
	} catch {
		return false;
	}
}

function probeWebgl(): boolean {
	try {
		const canvas = document.createElement("canvas");
		const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
		if (!gl) return false;
		// Free the probe context immediately — it exists only to answer the question.
		gl.getExtension("WEBGL_lose_context")?.loseContext();
		return true;
	} catch {
		return false;
	}
}

/** Probe the live environment; headless/SSR contexts get the weakest possible report. */
export function probeEnvironment(): CapabilityProbe {
	if (typeof window === "undefined" || typeof document === "undefined") {
		return { reducedMotion: false, cores: 0, webgl: false, canvas2d: false };
	}
	let reducedMotion = false;
	try {
		reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	} catch {
		reducedMotion = false;
	}
	return {
		reducedMotion,
		cores: typeof navigator !== "undefined" ? (navigator.hardwareConcurrency ?? 0) : 0,
		webgl: probeWebgl(),
		canvas2d: probeCanvas2d(),
	};
}
