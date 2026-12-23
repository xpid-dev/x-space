/**
 * Graphics mode store (M5) — reactive wrapper over the pure primitives.
 *
 * Mirrors the mute store's shape (small runes module + persisted preference),
 * with three M5-specific guarantees:
 *
 * 1. **Capability default.** With no stored preference the effective mode is
 *    `detectGraphicsDefault()` — computed once per page load from injected
 *    environment probes (reduced motion, cores, canvas support).
 * 2. **Reduced motion is authoritative.** Under `prefers-reduced-motion:
 *    reduce` the effective mode is ALWAYS `classic`, whatever the preference
 *    says. The user preference is retained (never overwritten) so it returns
 *    when RM switches off, and the UI disables the toggle with an annotation
 *    instead of letting it appear to do nothing.
 * 3. **Testable seams.** `createGraphicsStore(deps)` is a factory: unit tests
 *    inject fakes for storage, capability detection, and the RM watcher. The
 *    production singleton wires the browser implementations below.
 */
import { loadGraphicsMode, persistGraphicsMode } from "$lib/stores/persistence";
import { detectGraphicsDefault, type GraphicsMode, MIN_CORES_FOR_ENHANCED } from "./graphics";

/** Injectable environment for the store factory (unit tests fake all of it). */
export interface GraphicsStoreDeps {
	/** The persisted preference, or null when unset/corrupt. */
	loadPreference(): GraphicsMode | null;
	/** Persists a newly chosen preference (best-effort). */
	persistPreference(mode: GraphicsMode): void;
	/** The capability default for this device (computed once at creation). */
	detectDefault(): GraphicsMode;
	/** Whether reduced motion is on right now. */
	initialReducedMotion(): boolean;
	/** Subscribes to live RM changes; returns the unsubscribe function. */
	watchReducedMotion(onChange: (reduced: boolean) => void): () => void;
}

/** The reactive graphics surface consumed by the view layer. */
export interface GraphicsStore {
	/** The mode the renderer must use RIGHT NOW (RM forces classic). */
	get mode(): GraphicsMode;
	/** The user's persisted choice, or null (capability default applies). */
	get preference(): GraphicsMode | null;
	/** The boot-time capability default (stable for the page load). */
	get detectedDefault(): GraphicsMode;
	/** Live reduced-motion state. */
	get reducedMotion(): boolean;
	/** True while RM locks the mode — the UI disables the toggle. */
	get toggleDisabled(): boolean;
	/** Chooses (and persists) a preference; effective mode may stay classic under RM. */
	setMode(mode: GraphicsMode): void;
	/** Flips the preference. */
	toggle(): void;
	/** Detaches the RM watcher (test teardown; the singleton never calls it). */
	dispose(): void;
}

/** Builds an isolated graphics store from injected dependencies. */
export function createGraphicsStore(deps: GraphicsStoreDeps): GraphicsStore {
	let preference = $state<GraphicsMode | null>(deps.loadPreference());
	let reducedMotion = $state(deps.initialReducedMotion());
	// Capability is a per-page-load fact — probe once, never re-derive.
	const detectedDefault = deps.detectDefault();
	const effective = $derived(reducedMotion ? "classic" : (preference ?? detectedDefault));

	const unsubscribe = deps.watchReducedMotion((reduced) => {
		reducedMotion = reduced;
	});

	function setMode(mode: GraphicsMode): void {
		preference = mode;
		deps.persistPreference(mode);
	}

	return {
		get mode() {
			return effective;
		},
		get preference() {
			return preference;
		},
		get detectedDefault() {
			return detectedDefault;
		},
		get reducedMotion() {
			return reducedMotion;
		},
		get toggleDisabled() {
			return reducedMotion;
		},
		setMode,
		toggle() {
			setMode(effective === "enhanced" ? "classic" : "enhanced");
		},
		dispose() {
			unsubscribe();
		},
	};
}

// ---------- browser wiring (production singleton) ----------

/** Probes for a WebGL context, then releases it — capability only. */
function probeWebgl(): boolean {
	try {
		const canvas = document.createElement("canvas");
		// "experimental-webgl" is legacy and untyped — every browser that
		// supports WebGL answers the canonical "webgl" identifier.
		const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
		if (gl === null) return false;
		gl.getExtension("WEBGL_lose_context")?.loseContext();
		return true;
	} catch {
		return false;
	}
}

/** Probes for a 2D canvas context — the backdrop's actual requirement. */
function probeCanvas2d(): boolean {
	try {
		return document.createElement("canvas").getContext("2d") !== null;
	} catch {
		return false;
	}
}

/** The capability default for the current browser (classic outside a browser). */
export function detectGraphicsDefaultInBrowser(): GraphicsMode {
	if (typeof window === "undefined" || typeof document === "undefined") return "classic";
	return detectGraphicsDefault({
		reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
		// Browsers that hide the value (privacy modes) get the 4-core benefit
		// of the doubt — the heuristic must not punish them blindly.
		hardwareConcurrency: navigator.hardwareConcurrency ?? MIN_CORES_FOR_ENHANCED,
		webgl: probeWebgl(),
		canvas2d: probeCanvas2d(),
	});
}

const browserDeps: GraphicsStoreDeps = {
	loadPreference: () => loadGraphicsMode(),
	persistPreference: (mode) => persistGraphicsMode(mode),
	detectDefault: detectGraphicsDefaultInBrowser,
	initialReducedMotion: () =>
		typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
	watchReducedMotion: (onChange) => {
		if (typeof window === "undefined") return () => undefined;
		const query = window.matchMedia("(prefers-reduced-motion: reduce)");
		const handler = (event: MediaQueryListEvent) => onChange(event.matches);
		query.addEventListener("change", handler);
		return () => query.removeEventListener("change", handler);
	},
};

/** The app-wide graphics store (module singleton, like the mute store). */
export const graphicsStore = createGraphicsStore(browserDeps);
