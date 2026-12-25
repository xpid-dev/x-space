import type { StorageLike } from "./persistence";

export type GraphicsMode = "classic" | "enhanced";

export const GRAPHICS_KEY = "x-space:graphics";

export interface Capabilities {
	reducedMotion: boolean;
	hardwareConcurrency: number;
	hasCanvas2d: boolean;
	hasWebgl: boolean;
}

export interface CanvasLike {
	getContext(kind: "2d" | "webgl"): unknown;
}

export interface CapabilityProbeInput {
	reducedMotion: boolean;
	hardwareConcurrency?: number;
	createCanvas?: () => CanvasLike | null;
}

export interface CanvasSupport {
	hasCanvas2d: boolean;
	hasWebgl: boolean;
}

interface LoseContextExtension {
	loseContext?: () => void;
}

interface WebglLike {
	getExtension?: (name: string) => unknown;
}

function defaultStorage(): StorageLike | null {
	try {
		if (typeof localStorage === "undefined") return null;
		return localStorage;
	} catch {
		return null;
	}
}

function releaseWebgl(gl: unknown): void {
	if (!gl || typeof gl !== "object") return;
	const candidate = gl as WebglLike;
	if (typeof candidate.getExtension !== "function") return;
	try {
		const ext = candidate.getExtension("WEBGL_lose_context") as LoseContextExtension | null;
		ext?.loseContext?.();
	} catch {
		// Context release is best-effort; never fail capability detection.
	}
}

/**
 * Probes a throwaway canvas for 2D + WebGL support. The WebGL context is
 * explicitly released so repeated/module-load probes never leak contexts.
 */
export function probeCanvasSupport(createCanvas: () => CanvasLike | null): CanvasSupport {
	let hasCanvas2d = false;
	let hasWebgl = false;
	try {
		const canvas2d = createCanvas();
		if (canvas2d) {
			try {
				hasCanvas2d = canvas2d.getContext("2d") !== null;
			} catch {
				hasCanvas2d = false;
			}
		}
	} catch {
		hasCanvas2d = false;
	}
	try {
		const canvasGl = createCanvas();
		if (canvasGl) {
			try {
				const gl = canvasGl.getContext("webgl");
				if (gl) {
					hasWebgl = true;
					releaseWebgl(gl);
				}
			} catch {
				hasWebgl = false;
			}
		}
	} catch {
		hasWebgl = false;
	}
	return { hasCanvas2d, hasWebgl };
}

function defaultCreateCanvas(): CanvasLike | null {
	if (typeof document === "undefined") return null;
	try {
		return document.createElement("canvas") as CanvasLike;
	} catch {
		return null;
	}
}

/** Pure capability detection with an injectable canvas factory for tests. */
export function detectCapabilities(input: CapabilityProbeInput): Capabilities {
	const support = probeCanvasSupport(input.createCanvas ?? defaultCreateCanvas);
	return {
		reducedMotion: input.reducedMotion,
		hardwareConcurrency:
			typeof input.hardwareConcurrency === "number" && Number.isFinite(input.hardwareConcurrency)
				? Math.max(0, input.hardwareConcurrency)
				: 0,
		...support,
	};
}

export function readReducedMotionPreference(): boolean {
	if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
	try {
		return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	} catch {
		return false;
	}
}

export function detectBrowserCapabilities(): Capabilities {
	if (typeof window === "undefined" || typeof document === "undefined") {
		return {
			reducedMotion: false,
			hardwareConcurrency: 0,
			hasCanvas2d: false,
			hasWebgl: false,
		};
	}
	const hardwareConcurrency =
		typeof navigator !== "undefined" && Number.isFinite(navigator.hardwareConcurrency)
			? navigator.hardwareConcurrency
			: 0;
	return detectCapabilities({
		reducedMotion: readReducedMotionPreference(),
		hardwareConcurrency,
	});
}

export function defaultGraphicsMode(capabilities: Capabilities): GraphicsMode {
	if (capabilities.reducedMotion || !capabilities.hasCanvas2d) return "classic";
	if (capabilities.hasWebgl && capabilities.hardwareConcurrency >= 4) return "enhanced";
	return "classic";
}

export function canUseEnhanced(capabilities: Capabilities): boolean {
	return !capabilities.reducedMotion && capabilities.hasCanvas2d;
}

/**
 * Explicit `enhanced` is honored whenever canvas 2D exists and reduced motion
 * is off. Reduced motion always wins over a stored preference.
 */
export function resolveEffectiveMode(
	stored: GraphicsMode | null,
	capabilities: Capabilities,
): GraphicsMode {
	if (capabilities.reducedMotion || !capabilities.hasCanvas2d) return "classic";
	if (stored === "classic" || stored === "enhanced") return stored;
	return defaultGraphicsMode(capabilities);
}

export function loadGraphicsPreference(
	storage: StorageLike | null = defaultStorage(),
): GraphicsMode | null {
	if (!storage) return null;
	try {
		const raw = storage.getItem(GRAPHICS_KEY);
		if (raw === "classic" || raw === "enhanced") return raw;
		return null;
	} catch {
		return null;
	}
}

export function saveGraphicsPreference(
	mode: GraphicsMode,
	storage: StorageLike | null = defaultStorage(),
): boolean {
	if (!storage) return false;
	try {
		storage.setItem(GRAPHICS_KEY, mode);
		return true;
	} catch {
		return false;
	}
}
