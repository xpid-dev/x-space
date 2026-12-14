/**
 * Reactive Graphics Mode store (Milestone 5).
 *
 * Owns the `Classic HUD` vs. `Enhanced Visuals` preference: a sensible
 * capability-based default at boot, an explicit persisted choice once the
 * player toggles, and — above both — `prefers-reduced-motion`, which always
 * forces Classic and disables heavy animation automatically.
 *
 * The store is deliberately independent of `GameState`: switching modes mid
 * game never touches the match (E2E-verified).
 */

import { prefersReducedMotion } from "svelte/motion";
import {
	type CapabilityProbe,
	type GraphicsMode,
	probeEnvironment,
} from "$lib/graphics/capabilities";
import { resolveInitialMode, writeStoredMode } from "./graphics-prefs";

/** The player's stored choice (what the toggle flips and persists). */
let mode = $state<GraphicsMode>(resolveInitialMode());

/** Boot-time capability report — surfaced in the toggle's tooltip/copy. */
const capabilities = $state.raw<CapabilityProbe>(probeEnvironment());

/**
 * The mode the view layer actually runs: reduced motion wins over everything.
 * `MediaQuery.current` is rune-reactive, so flipping the OS setting remounts
 * the canvas layers and disables heavy animation without a reload.
 */
const effective = $derived<GraphicsMode>(prefersReducedMotion.current ? "classic" : mode);

export const graphics = {
	/** The stored preference (may be overridden by reduced motion). */
	get mode(): GraphicsMode {
		return mode;
	},
	/** The mode the view layer must run right now. */
	get effective(): GraphicsMode {
		return effective;
	},
	get reducedMotion(): boolean {
		return prefersReducedMotion.current;
	},
	get capabilities(): CapabilityProbe {
		return capabilities;
	},
	/** True when the stored preference is being overridden by reduced motion. */
	get overridden(): boolean {
		return prefersReducedMotion.current && mode === "enhanced";
	},

	setMode(next: GraphicsMode): void {
		mode = next;
		writeStoredMode(next);
	},

	toggle(): void {
		this.setMode(mode === "enhanced" ? "classic" : "enhanced");
	},
};
