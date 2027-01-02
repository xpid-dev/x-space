/**
 * Graphics mode store (M5, docs/6-milestone-graphics.md §1).
 *
 * Owns the *effective* presentation mode: the persisted preference
 * (persistence.ts is the canonical storage module) hard-overridden to
 * Classic under `prefers-reduced-motion`. The stored preference is never
 * overwritten by the override — clearing the OS setting restores it.
 * Toggling swaps presentation only; it never touches game state, busy
 * flags, or choreography, so mid-game/mid-flight switching is seamless.
 */
import { detectDefaultGraphics, type GraphicsMode } from "$lib/motion/capabilities";
import { loadGraphicsPref, storeGraphicsPref } from "./persistence";

/** null = no explicit choice yet → fall back to the detected default. */
let pref: GraphicsMode | null = loadGraphicsPref();
let reduced = false;
let detectedDefault: GraphicsMode | null = null;

function defaultMode(): GraphicsMode {
	if (detectedDefault === null) detectedDefault = detectDefaultGraphics();
	return detectedDefault;
}

function effectiveMode(): GraphicsMode {
	if (reduced) return "classic";
	return pref ?? defaultMode();
}

/** Reactive internals — $state must anchor on a variable declaration. */
const graphicsState = $state<{ mode: GraphicsMode; reducedMotion: boolean }>({
	/** Effective mode the view renders (Classic under reduced motion). */
	mode: "classic",
	/** True when the OS forces reduced motion (the toggle hides itself). */
	reducedMotion: false,
});

/** Read-only public face of the store (toggleGraphics is the sole writer). */
export const graphics = {
	get mode(): GraphicsMode {
		return graphicsState.mode;
	},
	get reducedMotion(): boolean {
		return graphicsState.reducedMotion;
	},
};

/** Re-derive the effective mode from the stored preference + OS motion. */
function syncGraphics(): void {
	graphicsState.mode = effectiveMode();
	graphicsState.reducedMotion = reduced;
}

/** Boot the store and track live OS reduced-motion changes. */
function initGraphics(): void {
	if (typeof window !== "undefined") {
		const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
		reduced = mq.matches;
		// A mid-session OS flip re-derives the mode without overwriting the
		// stored preference (CSS media queries cannot stop a running rAF loop).
		mq.addEventListener("change", () => {
			reduced = mq.matches;
			syncGraphics();
		});
	}
	syncGraphics();
}

/**
 * Sole writer of the preference: flips the commander's *chosen* mode
 * (the detected default when none was stored), persists it, and re-derives
 * the effective mode. Flipping the preference — not the effective mode —
 * keeps the stored choice honest under the reduced-motion override.
 */
export function toggleGraphics(): void {
	const currentPref = pref ?? defaultMode();
	pref = currentPref === "enhanced" ? "classic" : "enhanced";
	storeGraphicsPref(pref);
	graphicsState.mode = effectiveMode();
}

initGraphics();
