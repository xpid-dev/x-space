/**
 * Device capability evaluation for the Graphics Mode default.
 * Pure TypeScript — no DOM access — so the decision matrix is unit-testable.
 * The Svelte store in `src/lib/stores/graphics.svelte.ts` gathers the real
 * environment values and feeds them into `evaluateDefaultMode`.
 */

/** Either rendering preset offered by the Graphics Mode toggle. */
export type GraphicsMode = "classic" | "enhanced";

/** The observable device capabilities used to pick a default Graphics Mode. */
export interface CapabilityEnv {
	/** True when the user prefers reduced motion (`prefers-reduced-motion`). */
	prefersReducedMotion: boolean;
	/** `navigator.hardwareConcurrency`, or null when unavailable. */
	hardwareConcurrency: number | null;
	/** True when a WebGL context can be created. */
	webgl: boolean;
	/** True when a 2D canvas context can be created. */
	canvas: boolean;
}

/** Cores required before the Enhanced Visuals default is considered. */
export const MIN_CORES_FOR_ENHANCED = 4;

/**
 * Pick a sensible default Graphics Mode from the device capabilities:
 * - No canvas support → Classic HUD (the CSS Grid fallback is all there is).
 * - Reduced-motion preference → Classic HUD, and heavy animations stay off.
 * - No WebGL or few CPU cores → Classic HUD to protect the frame budget.
 * - Otherwise → Enhanced Visuals.
 */
export function evaluateDefaultMode(env: CapabilityEnv): GraphicsMode {
	if (!env.canvas) return "classic";
	if (env.prefersReducedMotion) return "classic";
	if (!env.webgl) return "classic";
	const cores = env.hardwareConcurrency ?? MIN_CORES_FOR_ENHANCED;
	return cores >= MIN_CORES_FOR_ENHANCED ? "enhanced" : "classic";
}
