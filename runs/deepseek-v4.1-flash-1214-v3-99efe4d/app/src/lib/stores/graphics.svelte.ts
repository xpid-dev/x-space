import {
	type Capabilities,
	canUseEnhanced,
	detectBrowserCapabilities,
	type GraphicsMode,
	loadGraphicsPreference,
	readReducedMotionPreference,
	resolveEffectiveMode,
	saveGraphicsPreference,
} from "./graphicsPrefs";
import type { StorageLike } from "./persistence";

export type { Capabilities, GraphicsMode } from "./graphicsPrefs";

export type ReducedMotionWatcher = (onChange: (reduced: boolean) => void) => () => void;

export interface GraphicsStoreOptions {
	capabilities?: Capabilities;
	storage?: StorageLike | null;
	watchReducedMotion?: ReducedMotionWatcher;
}

function defaultStorage(): StorageLike | null {
	try {
		if (typeof localStorage === "undefined") return null;
		return localStorage;
	} catch {
		return null;
	}
}

function defaultWatchReducedMotion(onChange: (reduced: boolean) => void): () => void {
	if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
		return () => {};
	}
	try {
		const media = window.matchMedia("(prefers-reduced-motion: reduce)");
		onChange(media.matches);
		const listener = (event: MediaQueryListEvent) => onChange(event.matches);
		media.addEventListener("change", listener);
		return () => media.removeEventListener("change", listener);
	} catch {
		return () => {};
	}
}

export class GraphicsStore {
	stored = $state<GraphicsMode | null>(null);
	capabilities = $state.raw<Capabilities>({
		reducedMotion: false,
		hardwareConcurrency: 0,
		hasCanvas2d: false,
		hasWebgl: false,
	});
	#storage: StorageLike | null;
	#watch: ReducedMotionWatcher;
	#detach: (() => void) | null = null;

	constructor(options: GraphicsStoreOptions = {}) {
		this.#storage = options.storage === undefined ? defaultStorage() : options.storage;
		this.#watch = options.watchReducedMotion ?? defaultWatchReducedMotion;
		this.stored = loadGraphicsPreference(this.#storage);
		this.capabilities = options.capabilities ?? detectBrowserCapabilities();
	}

	get effectiveMode(): GraphicsMode {
		return resolveEffectiveMode(this.stored, this.capabilities);
	}

	get enhanced(): boolean {
		return this.effectiveMode === "enhanced";
	}

	get canEnhance(): boolean {
		return canUseEnhanced(this.capabilities);
	}

	get reducedMotion(): boolean {
		return this.capabilities.reducedMotion;
	}

	setMode(mode: GraphicsMode): void {
		this.stored = mode;
		saveGraphicsPreference(mode, this.#storage);
	}

	toggle(): void {
		if (!this.canEnhance) return;
		this.setMode(this.effectiveMode === "enhanced" ? "classic" : "enhanced");
	}

	/** Idempotently mirrors the live reduced-motion media query. Returns cleanup. */
	attach(): () => void {
		if (this.#detach) return () => {};
		const stop = this.#watch((reduced) => {
			if (this.capabilities.reducedMotion !== reduced) {
				this.capabilities = { ...this.capabilities, reducedMotion: reduced };
			}
		});
		if (this.capabilities.reducedMotion !== readReducedMotionPreference()) {
			this.capabilities = {
				...this.capabilities,
				reducedMotion: readReducedMotionPreference(),
			};
		}
		let disposed = false;
		const cleanup = () => {
			if (disposed) return;
			disposed = true;
			if (this.#detach === cleanup) {
				this.#detach = null;
				stop();
			}
		};
		this.#detach = cleanup;
		return cleanup;
	}
}

export const graphicsStore = new GraphicsStore();
