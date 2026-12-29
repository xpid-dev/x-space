import { defaultMode, prefersReducedMotion } from "$lib/graphics/capabilities";
import { type GraphicsMode, loadGraphicsMode, writeGraphicsMode } from "$lib/stores/persistence";

/**
 * Graphics-mode store (docs/6-milestone-graphics.md): the persisted player
 * preference plus live OS reduced-motion detection.
 *
 * Invariants:
 * - `mode` is only ever the *persisted preference*; it is never clobbered by
 *   an OS reduced-motion flip mid-session (the review's explicit rule).
 * - `effectiveMode` / `enhanced` are the view-layer truth: reduced motion
 *   always wins, so heavy animation can never run against the OS preference.
 * - Toggling only flips view state — no game state, no engine involvement.
 */
class GraphicsStore {
	/** Persisted preference: null until resolved (first read) — never written by detection. */
	mode = $state<GraphicsMode | null>(null);
	reduceMotion = $state(prefersReducedMotion());
	/**
	 * Diagnostics for teardown tests: live backdrop mounts + visibility pause.
	 * Deliberately NOT $state — SpaceBackdrop's effect mutates them, and a
	 * reactive read-modify-write there would retrigger the effect forever
	 * (effect_update_depth_exceeded). Nothing renders them; the test seam
	 * reads them from a non-reactive context.
	 */
	loops = 0;
	paused = false;

	private listening = false;
	private mediaQuery: MediaQueryList | null = null;
	private onMotionChange = (event: MediaQueryListEvent): void => {
		this.reduceMotion = event.matches;
	};

	constructor() {
		// Resolve the persisted pref (or capability default) at module load —
		// every read inside is typeof-guarded, so Node prerender stays safe.
		this.init();
	}

	/** Resolve the persisted pref (or the capability default) exactly once. */
	init(): void {
		if (this.mode !== null) return;
		this.mode = loadGraphicsMode() ?? defaultMode();
		this.watchMotion();
	}

	get effectiveMode(): GraphicsMode {
		if (this.reduceMotion) return "classic";
		return this.mode ?? "classic";
	}

	get enhanced(): boolean {
		return this.effectiveMode === "enhanced";
	}

	setMode(mode: GraphicsMode): void {
		this.init();
		this.mode = mode;
		writeGraphicsMode(mode);
	}

	toggle(): void {
		this.setMode(this.effectiveMode === "enhanced" ? "classic" : "enhanced");
	}

	/** Toggle is a no-op under reduced motion: the OS preference is authoritative. */
	get toggleable(): boolean {
		return !this.reduceMotion;
	}

	private watchMotion(): void {
		if (this.listening || typeof window === "undefined") return;
		this.listening = true;
		this.mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
		this.mediaQuery.addEventListener("change", this.onMotionChange);
	}
}

export const graphics = new GraphicsStore();
