/**
 * Capability detection — picks a sensible default Graphics Mode.
 *
 * Pure + injectable so tests inject fakes (no DOM, no `window`):
 * `detectCapabilities(env?)` reads the real browser environment when called
 * with no argument, and `defaultMode` is a pure function of a report.
 *
 * Strictness policy (fail closed): any detection failure reads as "no".
 * A device that cannot prove it can paint a canvas is Classic.
 */

import type { GraphicsMode } from "./mode";

export interface CapabilityReport {
	/** `prefers-reduced-motion: reduce` is active. */
	reducedMotion: boolean;
	/** `navigator.hardwareConcurrency` (0 when unavailable). */
	hardwareConcurrency: number;
	/** A 2D canvas context can be created. */
	canvas2d: boolean;
	/** A WebGL (or experimental WebGL) context can be created. */
	webgl: boolean;
}

/** Minimum core count considered "capable" for Enhanced Visuals. */
export const MIN_CONCURRENCY = 4;

export interface CapabilityEnv {
	reducedMotion: boolean;
	hardwareConcurrency: number;
	canvas2d: boolean;
	webgl: boolean;
}

/** The pure decision: Enhanced only when the device proves it can handle it. */
export function defaultMode(caps: CapabilityReport): GraphicsMode {
	if (caps.reducedMotion) return "classic";
	if (!caps.canvas2d && !caps.webgl) return "classic";
	if (caps.hardwareConcurrency < MIN_CONCURRENCY) return "classic";
	return "enhanced";
}

function tryCanvas2d(): boolean {
	try {
		const document = globalThis.document;
		if (!document?.createElement) return false;
		const canvas = document.createElement("canvas");
		return (canvas as HTMLCanvasElement).getContext("2d") !== null;
	} catch {
		return false;
	}
}

function tryWebgl(): boolean {
	try {
		const document = globalThis.document;
		if (!document?.createElement) return false;
		const canvas = document.createElement("canvas") as HTMLCanvasElement;
		const context = canvas.getContext("webgl") ?? canvas.getContext("experimental-webgl");
		return context !== null;
	} catch {
		return false;
	}
}

/** Read the real browser environment (called without arguments in the app). */
export function detectCapabilities(): CapabilityReport;
/** Read from an injected environment (tests). */
export function detectCapabilities(env: CapabilityEnv): CapabilityReport;
export function detectCapabilities(env?: CapabilityEnv): CapabilityReport {
	if (env) return { ...env };
	const reducedMotion = (() => {
		try {
			return globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
		} catch {
			return false;
		}
	})();
	const hardwareConcurrency = (() => {
		try {
			const navigator = globalThis.navigator;
			return typeof navigator?.hardwareConcurrency === "number" ? navigator.hardwareConcurrency : 0;
		} catch {
			return 0;
		}
	})();
	return {
		reducedMotion,
		hardwareConcurrency,
		canvas2d: tryCanvas2d(),
		webgl: tryWebgl(),
	};
}
