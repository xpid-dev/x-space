/**
 * Graphics Mode reactive store (M5, docs/6-milestone-graphics.md §1).
 *
 * `mode` is the persisted preference (x-space.graphics.v1); `effective` is what
 * the view layer obeys — `prefers-reduced-motion: reduce` forces `"classic"`
 * live, regardless of the stored value, and the Choreographer collapses every
 * beat to 0ms underneath. Capability detection lives in the pure ./graphics-core
 * module (unit-tested); the MQ predicate is shared with the Choreographer via
 * REDUCED_MOTION_QUERY so `effective` and `choreo.reduced` can never diverge.
 */

import {
	type GraphicsMode,
	REDUCED_MOTION_QUERY,
	resolveInitialMode,
} from "$lib/motion/graphics-core";
import { loadGraphics, saveGraphics } from "$lib/stores/persistence";

export { type GraphicsMode, REDUCED_MOTION_QUERY };

class GraphicsStore {
	/** Stored preference (persisted; survives reloads and New Game). */
	mode = $state<GraphicsMode>("classic");
	/** Live `prefers-reduced-motion` state (MQ listener, updated on change). */
	reduced = $state(false);
	/** What the view layer obeys — reduced motion always forces Classic. */
	effective = $derived<GraphicsMode>(this.reduced ? "classic" : this.mode);
	/** True when the user picked Enhanced but reduced motion is forcing Classic. */
	forcedClassic = $derived(this.reduced && this.mode === "enhanced");

	private mq: MediaQueryList | null = null;

	constructor() {
		// SSR-safe: loadGraphics/detection guard `typeof window` and degrade to classic.
		this.mode = resolveInitialMode();
		if (loadGraphics() === null && this.mode === "enhanced") {
			// Persist the detected default so later sessions stay deterministic.
			saveGraphics(this.mode);
		}
		this.ensureMotionPreference();
	}

	private ensureMotionPreference(): void {
		if (this.mq || typeof window === "undefined") {
			return;
		}
		this.mq = window.matchMedia(REDUCED_MOTION_QUERY);
		this.reduced = this.mq.matches;
		this.mq.addEventListener("change", this.onMotionPreference);
	}

	private onMotionPreference = (event: MediaQueryListEvent): void => {
		this.reduced = event.matches;
	};

	/** Persist the preference and swap visuals — never touches game state. */
	setMode(mode: GraphicsMode): void {
		this.mode = mode;
		saveGraphics(mode);
	}

	toggle(): void {
		this.setMode(this.mode === "enhanced" ? "classic" : "enhanced");
	}
}

export const graphics = new GraphicsStore();
