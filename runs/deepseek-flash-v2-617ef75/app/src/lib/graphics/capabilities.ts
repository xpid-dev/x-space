/**
 * Pure capability detection and persisted graphics-mode preference helpers.
 *
 * Browser APIs are guarded so the module stays safe during SSR, unit tests,
 * and environments where canvas or storage is blocked.
 */

export type GraphicsMode = "classic" | "enhanced";

export interface GraphicsCapabilities {
	readonly reducedMotion: boolean;
	readonly hardwareConcurrency: number;
	readonly canvas2d: boolean;
	readonly webgl: boolean;
}

export interface CapabilityProbe {
	readonly reducedMotion: boolean;
	readonly hardwareConcurrency: number;
	readonly canvas2d: boolean;
	readonly webgl: boolean;
}

export interface GraphicsStorage {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
}

export const GRAPHICS_STORAGE_KEY = "space-monopoly:graphics:v1";
export const MIN_ENHANCED_CORES = 4;
export const DEFAULT_ASSUMED_CORES = 4;

/** Chooses the default mode from measured capabilities. Reduced motion always wins. */
export function recommendGraphicsMode(capabilities: GraphicsCapabilities): GraphicsMode {
	if (
		capabilities.reducedMotion ||
		!capabilities.canvas2d ||
		!capabilities.webgl ||
		capabilities.hardwareConcurrency < MIN_ENHANCED_CORES
	) {
		return "classic";
	}
	return "enhanced";
}

function normalizeProbe(probe: CapabilityProbe): GraphicsCapabilities {
	const cores =
		Number.isFinite(probe.hardwareConcurrency) && probe.hardwareConcurrency > 0
			? Math.floor(probe.hardwareConcurrency)
			: DEFAULT_ASSUMED_CORES;
	return {
		reducedMotion: probe.reducedMotion === true,
		hardwareConcurrency: cores,
		canvas2d: probe.canvas2d === true,
		webgl: probe.webgl === true,
	};
}

function releaseProbeContext(context: RenderingContext): void {
	try {
		const gl = context as WebGLRenderingContext;
		if (typeof gl.getExtension !== "function") return;
		const ext = gl.getExtension("WEBGL_lose_context");
		ext?.loseContext();
	} catch {
		// Probe cleanup is best-effort.
	}
}

function probeCanvasSupport(): { canvas2d: boolean; webgl: boolean } {
	let canvas2d = false;
	let webgl = false;
	try {
		const c2d = document.createElement("canvas").getContext("2d");
		canvas2d = c2d !== null;
	} catch {
		canvas2d = false;
	}
	try {
		const canvas = document.createElement("canvas");
		const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
		webgl = gl !== null;
		if (gl) releaseProbeContext(gl);
	} catch {
		webgl = false;
	}
	return { canvas2d, webgl };
}

/**
 * Detects device capabilities. A synthetic probe can be supplied by unit tests;
 * otherwise the result is measured from the current browser environment.
 */
export function detectGraphicsCapabilities(probe?: CapabilityProbe): GraphicsCapabilities {
	if (probe) return normalizeProbe(probe);
	if (typeof window === "undefined" || typeof document === "undefined") {
		return normalizeProbe({
			reducedMotion: false,
			hardwareConcurrency: 0,
			canvas2d: false,
			webgl: false,
		});
	}

	const reducedMotion =
		typeof window.matchMedia === "function" &&
		window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	const reportedCores =
		typeof navigator !== "undefined" && typeof navigator.hardwareConcurrency === "number"
			? navigator.hardwareConcurrency
			: DEFAULT_ASSUMED_CORES;
	const { canvas2d, webgl } = probeCanvasSupport();

	return normalizeProbe({
		reducedMotion,
		hardwareConcurrency: reportedCores,
		canvas2d,
		webgl,
	});
}

export function parseGraphicsMode(raw: string | null): GraphicsMode | null {
	return raw === "classic" || raw === "enhanced" ? raw : null;
}

function resolveStorage(storage?: GraphicsStorage | null): GraphicsStorage | null {
	if (storage !== undefined) return storage;
	if (typeof window === "undefined") return null;
	try {
		return window.localStorage;
	} catch {
		return null;
	}
}

/** Reads the persisted explicit mode. Corrupt values are removed cleanly. */
export function readStoredGraphicsMode(storage?: GraphicsStorage | null): GraphicsMode | null {
	const backend = resolveStorage(storage);
	if (!backend) return null;
	let raw: string | null = null;
	try {
		raw = backend.getItem(GRAPHICS_STORAGE_KEY);
	} catch {
		return null;
	}
	const parsed = parseGraphicsMode(raw);
	if (raw !== null && parsed === null) {
		try {
			backend.removeItem(GRAPHICS_STORAGE_KEY);
		} catch {
			// Storage unavailable; nothing to clean up.
		}
	}
	return parsed;
}

export function writeStoredGraphicsMode(
	mode: GraphicsMode,
	storage?: GraphicsStorage | null,
): boolean {
	const backend = resolveStorage(storage);
	if (!backend) return false;
	try {
		backend.setItem(GRAPHICS_STORAGE_KEY, mode);
		return true;
	} catch {
		return false;
	}
}

export function clearStoredGraphicsMode(storage?: GraphicsStorage | null): void {
	const backend = resolveStorage(storage);
	if (!backend) return;
	try {
		backend.removeItem(GRAPHICS_STORAGE_KEY);
	} catch {
		// Storage unavailable; nothing to clean up.
	}
}
