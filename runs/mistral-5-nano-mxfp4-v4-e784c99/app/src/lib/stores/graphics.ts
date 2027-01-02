import type { SaveStorage } from "./persistence";

export const GRAPHICS_KEY = "space-monopoly.graphics";

export type GraphicsMode = "classic" | "enhanced";

export interface GraphicsCapabilities {
	reducedMotion: boolean;
	hardwareConcurrency: number;
	canvas: boolean;
	webgl: boolean;
}

export function isGraphicsMode(value: unknown): value is GraphicsMode {
	return value === "classic" || value === "enhanced";
}

export function canAnimateGraphics(capabilities: GraphicsCapabilities): boolean {
	return !capabilities.reducedMotion && capabilities.canvas;
}

/** Reduced motion and missing Canvas are hard overrides, not saved preferences. */
export function resolveGraphicsMode(
	preference: GraphicsMode | null,
	capabilities: GraphicsCapabilities,
): GraphicsMode {
	if (!canAnimateGraphics(capabilities)) return "classic";
	if (preference) return preference;
	return capabilities.webgl && capabilities.hardwareConcurrency > 4 ? "enhanced" : "classic";
}

export function readGraphicsPreference(storage: SaveStorage): GraphicsMode | null {
	try {
		const value: unknown = JSON.parse(storage.getItem(GRAPHICS_KEY) ?? "null");
		return isGraphicsMode(value) ? value : null;
	} catch {
		return null;
	}
}

export function writeGraphicsPreference(storage: SaveStorage, mode: GraphicsMode): boolean {
	try {
		storage.setItem(GRAPHICS_KEY, JSON.stringify(mode));
		return true;
	} catch {
		return false;
	}
}

/** Browser probing is isolated here so the resolver remains deterministic in Vitest. */
export function detectGraphicsCapabilities(): GraphicsCapabilities {
	if (typeof window === "undefined") {
		return { reducedMotion: false, hardwareConcurrency: 1, canvas: false, webgl: false };
	}
	const canvas = (() => {
		try {
			return Boolean(document.createElement("canvas").getContext("2d"));
		} catch {
			return false;
		}
	})();
	const webgl = (() => {
		try {
			return Boolean(document.createElement("canvas").getContext("webgl"));
		} catch {
			return false;
		}
	})();
	return {
		reducedMotion:
			typeof window.matchMedia === "function" &&
			window.matchMedia("(prefers-reduced-motion: reduce)").matches,
		hardwareConcurrency: window.navigator.hardwareConcurrency || 1,
		canvas,
		webgl,
	};
}
