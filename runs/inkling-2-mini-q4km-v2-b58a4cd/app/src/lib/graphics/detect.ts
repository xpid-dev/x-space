/**
 * Space Monopoly — Graphics capability detection.
 *
 * Decides whether a device is a good candidate for `Enhanced Visuals`
 * (animated canvas backdrop + heavy movement/warp effects) or should fall
 * back to `Classic HUD` (CSS Grid board + crisp baseline animation).
 *
 * The decision is pure and injectable so it can be unit-tested exhaustively
 * without a real browser. The browser probe (`detectCapabilities`) is the only
 * impure entry point and never throws.
 */

export type GraphicsMode = "classic" | "enhanced";

/** Everything the decision needs — plain data, easy to fabricate in tests. */
export interface GraphicsCapabilities {
	/** OS/browser reduced-motion preference (media query `reduce`). */
	prefersReducedMotion: boolean;
	/** `navigator.hardwareConcurrency` — logical cores. 0 means "unknown". */
	hardwareConcurrency: number;
	/** True when a 2D canvas context can be created (the backdrop's renderer). */
	hasCanvas2d: boolean;
	/** True when a WebGL context can be created (reported for future hardware-accelerated effects). */
	hasWebGL: boolean;
}

/** Devices with below this many logical cores stay classic — too weak for 60fps. */
export const MIN_HARDWARE_CORES = 4;

/**
 * Pure decision — no globals, no window access. Conservative by design:
 * unknown capabilities and reduced motion always resolve to Classic HUD.
 *
 * The backdrop and all Enhanced Effects are 2D-canvas based, so the binding
 * constraints are reduced-motion, core count, and 2D canvas support. WebGL
 * is probed and reported (ships with future hardware-accelerated passes) but
 * does not gate this milestone's Enhanced Visuals — the gate never asks for
 * a capability the renderer doesn't need.
 */
export function chooseGraphicsMode(caps: GraphicsCapabilities): GraphicsMode {
	if (caps.prefersReducedMotion) return "classic";
	if (caps.hardwareConcurrency < MIN_HARDWARE_CORES) return "classic";
	if (!caps.hasCanvas2d) return "classic";
	return "enhanced";
}

/**
 * Probe the live environment. Silent no-ops on every failure path — detection
 * must never crash the app, it just picks Classic HUD when unsure.
 */
export function detectCapabilities(): GraphicsCapabilities {
	if (typeof window === "undefined" || typeof document === "undefined") {
		return {
			prefersReducedMotion: false,
			hardwareConcurrency: 0,
			hasCanvas2d: false,
			hasWebGL: false,
		};
	}

	const prefersReducedMotion =
		typeof window.matchMedia === "function" &&
		window.matchMedia("(prefers-reduced-motion: reduce)").matches;

	const hardwareConcurrency =
		typeof navigator !== "undefined" && typeof navigator.hardwareConcurrency === "number"
			? navigator.hardwareConcurrency
			: 0;

	let hasCanvas2d = false;
	let hasWebGL = false;
	try {
		const canvas = document.createElement("canvas");
		hasCanvas2d = canvas.getContext("2d") !== null;
		let gl: unknown = null;
		try {
			gl =
				canvas.getContext("webgl2") ??
				canvas.getContext("webgl") ??
				canvas.getContext("experimental-webgl");
		} catch {
			gl = null;
		}
		hasWebGL = gl !== null;
	} catch {
		// Canvas unsupported or blocked — Classic HUD.
		hasCanvas2d = false;
		hasWebGL = false;
	}

	return { prefersReducedMotion, hardwareConcurrency, hasCanvas2d, hasWebGL };
}

/** Resolve the default mode for this device. */
export function defaultGraphicsMode(): GraphicsMode {
	return chooseGraphicsMode(detectCapabilities());
}
