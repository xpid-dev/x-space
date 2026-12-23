/**
 * Graphics mode primitives (M5) — pure, framework-free.
 *
 * The mode vocabulary and the capability detector live here so unit tests can
 * exercise the full truth table with an injected environment object (never
 * `window`), while the reactive store in `graphics.svelte.ts` wires these to
 * the browser. The engine never imports this module.
 */

/** The two rendering regimes: crisp CSS-grid fallback vs. the canvas layer. */
export type GraphicsMode = "classic" | "enhanced";

/** Everything the capability detector needs — injected, never read globally. */
export interface GraphicsCapabilityEnv {
	/** `prefers-reduced-motion: reduce` is authoritative: heavy motion is off. */
	readonly reducedMotion: boolean;
	/** `navigator.hardwareConcurrency`; treated as 4 when the browser hides it. */
	readonly hardwareConcurrency: number;
	/** A WebGL context could be created (probed once, then released). */
	readonly webgl: boolean;
	/** A 2D canvas context could be created — the backdrop's real requirement. */
	readonly canvas2d: boolean;
}

/**
 * Cores threshold for Enhanced Visuals. Below 4 logical cores the compositor
 * competes with the starfield for time slices and the 60 FPS floor is at
 * risk; 4 is the smallest modern phone/laptop baseline that keeps the board
 * smooth alongside the game loop. Tune deliberately, never silently.
 */
export const MIN_CORES_FOR_ENHANCED = 4;

/**
 * The sensible default mode for a device: reduced motion, weak hardware, or
 * a missing canvas stack each force Classic HUD; everything else can carry
 * the enhanced layer. Pure and unit-tested — no globals, no side effects.
 */
export function detectGraphicsDefault(env: GraphicsCapabilityEnv): GraphicsMode {
	if (env.reducedMotion) return "classic";
	if (env.hardwareConcurrency < MIN_CORES_FOR_ENHANCED) return "classic";
	// The backdrop is a 2D canvas; WebGL alone is never required, but a
	// browser that can provide NEITHER context cannot render the layer at all.
	if (!env.webgl && !env.canvas2d) return "classic";
	return "enhanced";
}

/** Type guard for the persisted preference (corrupt values decay to null). */
export function isGraphicsMode(value: unknown): value is GraphicsMode {
	return value === "classic" || value === "enhanced";
}
