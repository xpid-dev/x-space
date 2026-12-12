/**
 * Device capability detection for the optional graphics layer.
 *
 * This module is deliberately free of Svelte imports so the resolution rules
 * can be unit tested with an injected probe instead of a real browser.
 */

export type GraphicsMode = "classic" | "enhanced";

export type GraphicsDefaultReason =
	| "capable"
	| "reduced-motion"
	| "low-power"
	| "no-canvas"
	| "no-webgl";

export interface GraphicsCapabilities {
	readonly reducedMotion: boolean;
	readonly hardwareConcurrency: number;
	readonly deviceMemory: number | null;
	readonly canvas: boolean;
	readonly webgl: boolean;
	readonly supportsEnhanced: boolean;
	readonly reason: GraphicsDefaultReason;
}

export interface CapabilityProbe {
	readonly reducedMotion?: () => boolean;
	readonly hardwareConcurrency?: () => number;
	readonly deviceMemory?: () => number | null;
	readonly canvas?: () => boolean;
	readonly webgl?: () => boolean;
}

/** Below this core count the canvas layer is considered a battery/cooling risk. */
export const ENHANCED_MIN_CORES = 4;

export interface GraphicsModeResolution {
	readonly mode: GraphicsMode;
	readonly forced: boolean;
	/** Why the resolved mode differs from the stored preference, if it does. */
	readonly reason: GraphicsDefaultReason | null;
}

function normalizeCores(value: number | undefined): number {
	if (value === undefined || !Number.isFinite(value)) return 1;
	return Math.max(1, Math.floor(value));
}

function normalizeMemory(value: number | null | undefined): number | null {
	if (value === null || value === undefined || !Number.isFinite(value)) return null;
	return Math.max(0, value);
}

/**
 * Evaluate raw capability signals. Reduced motion always wins: it forces the
 * classic HUD and suppresses the canvas layer even on powerful devices.
 */
export function evaluateCapabilities(input: {
	readonly reducedMotion: boolean;
	readonly hardwareConcurrency?: number;
	readonly deviceMemory?: number | null;
	readonly canvas: boolean;
	readonly webgl: boolean;
}): GraphicsCapabilities {
	const hardwareConcurrency = normalizeCores(input.hardwareConcurrency);
	const deviceMemory = normalizeMemory(input.deviceMemory);
	const canvas = input.canvas === true;
	const webgl = input.webgl === true && canvas;

	let reason: GraphicsDefaultReason = "capable";
	if (input.reducedMotion) reason = "reduced-motion";
	else if (!canvas) reason = "no-canvas";
	else if (!webgl) reason = "no-webgl";
	else if (hardwareConcurrency < ENHANCED_MIN_CORES) reason = "low-power";

	return {
		reducedMotion: input.reducedMotion === true,
		hardwareConcurrency,
		deviceMemory,
		canvas,
		webgl,
		supportsEnhanced: reason === "capable",
		reason,
	};
}

/** Sensible first-run default: enhanced only on a capable, calm device. */
export function defaultGraphicsMode(capabilities: GraphicsCapabilities): GraphicsMode {
	return capabilities.supportsEnhanced ? "enhanced" : "classic";
}

/**
 * Resolve a persisted preference against the current capabilities. A stored
 * value is honoured when possible; otherwise the safe default wins.
 */
export function resolveGraphicsMode(
	stored: unknown,
	capabilities: GraphicsCapabilities,
): GraphicsModeResolution {
	const requested = stored === "classic" || stored === "enhanced" ? stored : null;
	const fallback = defaultGraphicsMode(capabilities);

	if (!requested) {
		return {
			mode: fallback,
			forced: !capabilities.supportsEnhanced,
			reason: capabilities.supportsEnhanced ? null : capabilities.reason,
		};
	}

	if (!capabilities.supportsEnhanced && requested === "enhanced") {
		return { mode: "classic", forced: true, reason: capabilities.reason };
	}

	return { mode: requested, forced: false, reason: null };
}

function browserReducedMotion(): boolean {
	if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
	try {
		return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	} catch {
		return false;
	}
}

function browserCanvas(): boolean {
	if (typeof document === "undefined") return false;
	try {
		return typeof document.createElement("canvas").getContext === "function";
	} catch {
		return false;
	}
}

function browserWebgl(): boolean {
	if (typeof document === "undefined") return false;
	try {
		const canvas = document.createElement("canvas");
		const context =
			canvas.getContext("webgl2") ??
			canvas.getContext("webgl") ??
			canvas.getContext("experimental-webgl");
		return Boolean(context);
	} catch {
		return false;
	}
}

function browserCores(): number {
	if (typeof navigator === "undefined") return 1;
	return navigator.hardwareConcurrency ?? 1;
}

function browserMemory(): number | null {
	if (typeof navigator === "undefined") return null;
	const scope = navigator as Navigator & { deviceMemory?: number };
	return scope.deviceMemory ?? null;
}

/** Default browser probe; safe in non-DOM environments. */
export function browserCapabilityProbe(): Required<CapabilityProbe> {
	return {
		reducedMotion: browserReducedMotion,
		hardwareConcurrency: browserCores,
		deviceMemory: browserMemory,
		canvas: browserCanvas,
		webgl: browserWebgl,
	};
}

/** Detect capabilities, optionally with injected probes for deterministic tests. */
export function detectGraphicsCapabilities(
	probe: CapabilityProbe = browserCapabilityProbe(),
): GraphicsCapabilities {
	const reducedMotion = probe.reducedMotion?.() === true;
	const hardwareConcurrency = probe.hardwareConcurrency?.();
	const deviceMemory = probe.deviceMemory?.() ?? null;
	const canvas = probe.canvas?.() === true;
	const webgl = probe.webgl?.() === true;

	return evaluateCapabilities({
		reducedMotion,
		hardwareConcurrency,
		deviceMemory,
		canvas,
		webgl,
	});
}

/** Human-readable explanation used by the toggle's accessible hint. */
export function capabilityLabel(capabilities: GraphicsCapabilities): string {
	switch (capabilities.reason) {
		case "reduced-motion":
			return "Reduced motion is enabled, so the classic HUD is active.";
		case "no-webgl":
			return "WebGL is unavailable, so only the classic HUD can run.";
		case "no-canvas":
			return "Canvas is unavailable, so only the classic HUD can run.";
		case "low-power":
			return `Enhanced visuals need ${ENHANCED_MIN_CORES}+ CPU cores.`;
		default:
			return "Enhanced visuals are supported on this device.";
	}
}
