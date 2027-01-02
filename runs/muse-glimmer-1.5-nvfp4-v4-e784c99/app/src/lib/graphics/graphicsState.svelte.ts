import { loadGraphics, saveGraphics } from "$lib/stores/persistence";
import {
	decideDefault,
	detectCapabilities,
	type GraphicsMode,
	watchReducedMotion,
} from "./capabilities";

/** Graphics preference + reduced-motion tracking. Purely presentational. */
export class GraphicsState {
	graphicsMode = $state<GraphicsMode>("classic");
	reducedMotion = $state(false);
	private unwatch: (() => void) | null = null;

	constructor() {
		const cap = detectCapabilities();
		this.reducedMotion = cap.reducedMotion;
		this.graphicsMode = loadGraphics() ?? decideDefault(cap);
		this.unwatch = watchReducedMotion((m) => {
			this.reducedMotion = m;
		});
	}

	get enhancedVisuals(): boolean {
		return !this.reducedMotion && this.graphicsMode === "enhanced";
	}

	toggle(): void {
		this.graphicsMode = this.graphicsMode === "enhanced" ? "classic" : "enhanced";
		saveGraphics(this.graphicsMode);
	}

	destroy(): void {
		this.unwatch?.();
		this.unwatch = null;
	}
}
