import {
	detectGraphicsCapabilities,
	type GraphicsCapabilities,
	type GraphicsMode,
	readStoredGraphicsMode,
	recommendGraphicsMode,
	writeStoredGraphicsMode,
} from "$lib/graphics/capabilities";

class GraphicsStore {
	capabilities = $state<GraphicsCapabilities>(detectGraphicsCapabilities());
	reducedMotion = $state<boolean>(this.capabilities.reducedMotion);
	/** Explicit pilot preference, or null when following the capability default. */
	preference = $state<GraphicsMode | null>(readStoredGraphicsMode());

	recommended = $derived(recommendGraphicsMode(this.capabilities));

	/** Reduced motion always forces the lightweight Classic HUD, even if Enhanced was saved. */
	effectiveMode = $derived<GraphicsMode>(
		this.reducedMotion ? "classic" : (this.preference ?? this.recommended),
	);

	isEnhanced = $derived(this.effectiveMode === "enhanced");

	#cleanup: (() => void) | null = null;

	/** Subscribes to prefers-reduced-motion changes; returns an idempotent cleanup. */
	init(): () => void {
		if (this.#cleanup) return this.#cleanup;
		if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
			return () => {};
		}
		const query = window.matchMedia("(prefers-reduced-motion: reduce)");
		const sync = () => {
			this.reducedMotion = query.matches;
			this.capabilities = { ...this.capabilities, reducedMotion: query.matches };
		};
		sync();
		if (typeof query.addEventListener === "function") {
			query.addEventListener("change", sync);
		} else if (typeof query.addListener === "function") {
			query.addListener(sync);
		}
		const cleanup = () => {
			if (typeof query.removeEventListener === "function") {
				query.removeEventListener("change", sync);
			} else if (typeof query.removeListener === "function") {
				query.removeListener(sync);
			}
			this.#cleanup = null;
		};
		this.#cleanup = cleanup;
		return cleanup;
	}

	/** Sets an explicit mode. Enhanced is refused while reduced motion is active. */
	setMode(mode: GraphicsMode): boolean {
		if (mode === "enhanced" && this.reducedMotion) return false;
		this.preference = mode;
		writeStoredGraphicsMode(mode);
		return true;
	}

	toggle(): void {
		if (this.reducedMotion) return;
		this.setMode(this.effectiveMode === "enhanced" ? "classic" : "enhanced");
	}

	/** Test seam: forget the persisted preference and follow the capability default again. */
	resetPreference(): void {
		this.preference = null;
	}
}

export const graphicsStore = new GraphicsStore();
