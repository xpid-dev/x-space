/**
 * Reactive Graphics Mode controller (Milestone 5).
 *
 * Single source of truth for the `Classic HUD` / `Enhanced Visuals`
 * preference: probes capabilities once on `init()` (first mount), loads
 * the persisted value, and owns the live `prefers-reduced-motion`
 * listener. The effective `mode` is a derived hard gate — reduced motion
 * always yields `classic` regardless of what is stored, and `setMode`
 * refuses changes while reduced motion is active.
 *
 * Starting `storedMode` at `classic` avoids an enhanced flash before
 * `init()` runs; `init()` is idempotent so a remount cannot double-bind
 * the listener or re-save.
 */

import { defaultStorage } from "$lib/stores/persistence";
import {
	decideDefaultMode,
	type GraphicsMode,
	loadGraphicsMode,
	probeCapabilities,
	saveGraphicsMode,
} from "./graphics";

export class GraphicsController {
	/** Persisted preference, before the reduced-motion gate. */
	storedMode = $state<GraphicsMode>("classic");
	detectedMode = $state<GraphicsMode>("classic");
	reducedMotion = $state(false);

	/** Effective mode: reduced motion always forces Classic HUD. */
	mode = $derived<GraphicsMode>(this.reducedMotion ? "classic" : this.storedMode);
	enhanced = $derived(this.mode === "enhanced");
	/** The toggle is disabled under reduced motion. */
	disabled = $derived(this.reducedMotion);

	private mediaQuery: MediaQueryList | null = null;
	private onChange: (() => void) | null = null;
	private initialized = false;

	init(): void {
		if (this.initialized || typeof window === "undefined") return;
		this.initialized = true;
		const report = probeCapabilities({
			reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
			hardwareConcurrency: navigator.hardwareConcurrency,
			createCanvas: () => {
				try {
					return document.createElement("canvas");
				} catch {
					return null;
				}
			},
		});
		this.detectedMode = decideDefaultMode(report);
		this.reducedMotion = report.reducedMotion;
		const storage = defaultStorage();
		if (storage) this.storedMode = loadGraphicsMode(storage, this.detectedMode, this.reducedMotion);
		this.mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
		this.onChange = () => {
			this.reducedMotion = this.mediaQuery?.matches ?? false;
		};
		this.mediaQuery.addEventListener("change", this.onChange);
	}

	setMode(mode: GraphicsMode): void {
		if (this.reducedMotion || mode === this.storedMode) return;
		this.storedMode = mode;
		const storage = defaultStorage();
		if (storage) saveGraphicsMode(storage, mode);
	}

	destroy(): void {
		if (this.mediaQuery && this.onChange) {
			this.mediaQuery.removeEventListener("change", this.onChange);
		}
		this.mediaQuery = null;
		this.onChange = null;
		this.initialized = false;
	}
}
