import {
	capabilityLabel,
	detectGraphicsCapabilities,
	evaluateCapabilities,
	type GraphicsCapabilities,
	type GraphicsMode,
	resolveGraphicsMode,
} from "$lib/graphics/capabilities";

/** Persisted visual preference; deliberately separate from the game save. */
export const GRAPHICS_MODE_KEY = "x-space.graphics.mode";

function readStoredMode(): GraphicsMode | null {
	if (typeof window === "undefined") return null;
	try {
		const value = window.localStorage.getItem(GRAPHICS_MODE_KEY);
		return value === "classic" || value === "enhanced" ? value : null;
	} catch {
		return null;
	}
}

function writeStoredMode(mode: GraphicsMode): void {
	if (typeof window === "undefined") return;
	try {
		window.localStorage.setItem(GRAPHICS_MODE_KEY, mode);
	} catch {
		// Private browsing may reject writes; the session preference still applies.
	}
}

class GraphicsSession {
	capabilities = $state<GraphicsCapabilities>(detectGraphicsCapabilities());
	/** The preference the user last requested, even if currently overridden. */
	storedMode = $state<GraphicsMode | null>(readStoredMode());
	mode = $state<GraphicsMode>(resolveGraphicsMode(this.storedMode, this.capabilities).mode);
	reducedMotion = $state(this.capabilities.reducedMotion);
	initialized = $state(false);
	/** Human-readable status for the settings control. */
	status = $state(capabilityLabel(this.capabilities));

	#query: MediaQueryList | null = null;
	#onMotionChange: ((event: MediaQueryListEvent) => void) | null = null;

	get enhanced(): boolean {
		return this.mode === "enhanced" && !this.reducedMotion;
	}

	get canEnhance(): boolean {
		return this.capabilities.supportsEnhanced;
	}

	/**
	 * Wire up live media-query changes. Call once from onMount; returns a
	 * cleanup that removes the listener when the flight deck unmounts.
	 */
	initialize(): () => void {
		if (this.initialized || typeof window === "undefined") return () => undefined;
		this.initialized = true;

		const capabilities = detectGraphicsCapabilities();
		this.capabilities = capabilities;
		this.reducedMotion = capabilities.reducedMotion;
		this.mode = resolveGraphicsMode(this.storedMode, capabilities).mode;
		this.status = capabilityLabel(capabilities);

		if (typeof window.matchMedia !== "function") return () => undefined;
		const query = window.matchMedia("(prefers-reduced-motion: reduce)");
		const onChange = (event: MediaQueryListEvent): void => {
			const next = evaluateCapabilities({
				reducedMotion: event.matches,
				hardwareConcurrency: capabilities.hardwareConcurrency,
				deviceMemory: capabilities.deviceMemory,
				canvas: capabilities.canvas,
				webgl: capabilities.webgl,
			});
			this.capabilities = next;
			this.reducedMotion = next.reducedMotion;
			this.mode = resolveGraphicsMode(this.storedMode, next).mode;
			this.status = capabilityLabel(next);
		};

		query.addEventListener("change", onChange);
		this.#query = query;
		this.#onMotionChange = onChange;

		return () => {
			query.removeEventListener("change", onChange);
			this.#query = null;
			this.#onMotionChange = null;
		};
	}

	setMode(mode: GraphicsMode): boolean {
		if (mode === "enhanced" && !this.capabilities.supportsEnhanced) return false;
		const resolved = resolveGraphicsMode(mode, this.capabilities);
		this.storedMode = mode;
		this.mode = resolved.mode;
		writeStoredMode(mode);
		return true;
	}

	toggle(): void {
		if (this.mode === "enhanced") {
			this.setMode("classic");
			return;
		}
		this.setMode("enhanced");
	}

	destroy(): void {
		if (this.#query && this.#onMotionChange) {
			this.#query.removeEventListener("change", this.#onMotionChange);
		}
		this.#query = null;
		this.#onMotionChange = null;
	}
}

export const graphicsSession = new GraphicsSession();
