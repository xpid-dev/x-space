/**
 * Device capability detection for the M5 graphics mode
 * (docs/6-milestone-graphics.md §1).
 *
 * Pure functions over an injectable environment so they are unit-testable
 * in Node; production callers omit `env` and read the browser globals.
 * Every global read is guarded — importing this module must never throw
 * outside a browser. No Svelte imports: this is the shared home of the
 * reduced-motion probe and the GraphicsMode union.
 */

/** The two presentation tiers; Classic is the crisp CSS-3D baseline. */
export type GraphicsMode = "classic" | "enhanced";

/** Logical-core floor for defaulting a device to Enhanced Visuals. */
export const MIN_CORES_FOR_ENHANCED = 4;

/** Minimal canvas surface the WebGL detector needs. */
export interface CanvasProbe {
	getContext(kind: string): unknown;
}

/** Injectable environment; omitted fields fall back to the globals. */
export interface CapabilityEnv {
	readonly matchMedia?: ((query: string) => { readonly matches: boolean } | null) | null;
	readonly hardwareConcurrency?: number;
	readonly makeCanvas?: (() => CanvasProbe | null) | null;
}

function globalEnv(): CapabilityEnv {
	return {
		matchMedia: typeof window === "undefined" ? null : (query) => window.matchMedia(query),
		hardwareConcurrency:
			typeof navigator === "undefined" ? undefined : navigator.hardwareConcurrency,
		makeCanvas: typeof document === "undefined" ? null : () => document.createElement("canvas"),
	};
}

function resolveEnv(env?: CapabilityEnv): CapabilityEnv {
	return env ?? globalEnv();
}

/** True when the OS asks for reduced motion (false when unknowable). */
export function detectReducedMotion(env?: CapabilityEnv): boolean {
	const probe = resolveEnv(env).matchMedia;
	if (!probe) return false;
	try {
		const query = probe("(prefers-reduced-motion: reduce)");
		return query !== null && query.matches === true;
	} catch {
		return false;
	}
}

/** True when a 2D canvas context can be created. */
export function supportsCanvas(env?: CapabilityEnv): boolean {
	const make = resolveEnv(env).makeCanvas;
	if (!make) return false;
	try {
		const canvas = make();
		return canvas !== null && canvas.getContext("2d") !== null;
	} catch {
		return false;
	}
}

/** True when a WebGL context can be created (modern or legacy probe). */
export function supportsWebGL(env?: CapabilityEnv): boolean {
	const make = resolveEnv(env).makeCanvas;
	if (!make) return false;
	try {
		const canvas = make();
		if (!canvas) return false;
		return canvas.getContext("webgl") !== null || canvas.getContext("experimental-webgl") !== null;
	} catch {
		return false;
	}
}

/** Logical core count; 0 when unknowable (conservative → Classic default). */
export function coreCount(env?: CapabilityEnv): number {
	const count = resolveEnv(env).hardwareConcurrency;
	return typeof count === "number" && Number.isFinite(count) && count > 0 ? count : 0;
}

/**
 * Sensible default while the commander has no explicit preference:
 * Enhanced only on capable hardware (canvas + WebGL + enough cores), and
 * never under prefers-reduced-motion.
 */
export function detectDefaultGraphics(env?: CapabilityEnv): GraphicsMode {
	if (detectReducedMotion(env)) return "classic";
	const e = resolveEnv(env);
	if (coreCount(e) >= MIN_CORES_FOR_ENHANCED && supportsCanvas(e) && supportsWebGL(e)) {
		return "enhanced";
	}
	return "classic";
}

/** Type guard for persisted graphics-preference values. */
export function isGraphicsMode(value: unknown): value is GraphicsMode {
	return value === "classic" || value === "enhanced";
}

/**
 * Live OS reduced-motion probe (false outside a browser). The single home
 * of this check — choreography, dialogs, and the graphics store all read
 * it from here.
 */
export function prefersReducedMotion(): boolean {
	return (
		typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
	);
}
