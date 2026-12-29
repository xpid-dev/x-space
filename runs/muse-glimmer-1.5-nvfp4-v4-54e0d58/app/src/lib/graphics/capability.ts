export type GraphicsMode = "classic" | "enhanced";

export interface CapabilityEnv {
	reducedMotion: boolean;
	hardwareConcurrency: number;
	canvas2d: boolean;
	webgl: boolean;
	/** Coarse (touch) pointers get a conservative default: phones stay Classic. */
	coarsePointer?: boolean;
}

export interface CapabilityDecision {
	defaultMode: GraphicsMode;
	supportsEnhanced: boolean;
}

/**
 * Pure defaulting policy. Reduced motion or no Canvas 2D makes Enhanced
 * unavailable outright; otherwise capable fine-pointer devices with
 * WebGL get an Enhanced default and everything else starts Classic.
 * The stored preference (when present) always wins over this default.
 */
export function detectCapability(env: CapabilityEnv): CapabilityDecision {
	const supportsEnhanced = env.canvas2d && !env.reducedMotion;
	if (!supportsEnhanced) return { defaultMode: "classic", supportsEnhanced: false };
	if (env.webgl && env.hardwareConcurrency >= 4 && !env.coarsePointer) {
		return { defaultMode: "enhanced", supportsEnhanced: true };
	}
	return { defaultMode: "classic", supportsEnhanced: true };
}

function probeBoolean(fn: () => boolean): boolean {
	try {
		return fn();
	} catch {
		return false;
	}
}

/**
 * Browser probe — never throws, never touches `window` unless called.
 * Canvas support is checked by actually creating a 2d context; WebGL by
 * creating a (throwaway) context, which is a capability test only — the
 * backdrop itself renders with Canvas 2D.
 */
export function probeCapability(): CapabilityEnv {
	const canvas2d = probeBoolean(() => {
		const canvas = document.createElement("canvas");
		return canvas.getContext("2d") !== null;
	});
	const webgl = probeBoolean(() => {
		const canvas = document.createElement("canvas");
		return canvas.getContext("webgl2") !== null || canvas.getContext("webgl") !== null;
	});
	return {
		reducedMotion: probeBoolean(
			() =>
				typeof window.matchMedia === "function" &&
				window.matchMedia("(prefers-reduced-motion: reduce)").matches,
		),
		hardwareConcurrency:
			typeof navigator !== "undefined" && navigator.hardwareConcurrency > 0
				? navigator.hardwareConcurrency
				: 1,
		canvas2d,
		webgl,
		coarsePointer: probeBoolean(
			() =>
				typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches,
		),
	};
}

export function isReducedMotionQuerySupported(): boolean {
	return probeBoolean(() => typeof window.matchMedia === "function");
}
