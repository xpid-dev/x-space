import { defaultMode, detectCapabilities } from "$lib/graphics/capabilities";
import {
	type GraphicsMode,
	readGraphicsMode,
	resolveEffectiveMode,
	writeGraphicsMode,
} from "$lib/graphics/mode";

/**
 * Reactive Graphics Mode state for the Classic HUD / Enhanced Visuals toggle.
 *
 * The persisted preference lives independently of the match save. On mount:
 * a valid stored mode is honored; otherwise the capability-derived default
 * (reduced motion or an unproven device → Classic) applies. The
 * reduced-motion kill-switch is a separate signal that refreshes on every
 * matchMedia change, so a toggle mid-game or an OS-level change takes
 * effect immediately with no game-state reset.
 */
class GraphicsStore {
	/** The persisted preference (what the toggle shows). */
	mode = $state<GraphicsMode>(readGraphicsMode() ?? defaultMode(detectCapabilities()));
	/** Live reduced-motion signal (OS-level, not the persisted preference). */
	reducedMotion = $state<boolean>(readReducedMotion());

	#unsubscribe: (() => void) | null = null;

	constructor() {
		this.#watchReducedMotion();
	}

	/** The kill-switched effective mode — what actually renders. */
	get effectiveMode(): GraphicsMode {
		return resolveEffectiveMode(this.mode, this.reducedMotion);
	}

	/** Flip the preference and persist it. Reduced motion stays authoritative. */
	toggle(): void {
		const next: GraphicsMode = this.mode === "enhanced" ? "classic" : "enhanced";
		this.mode = next;
		writeGraphicsMode(next);
	}

	/** Tear down the matchMedia subscription (module lifetime is the page). */
	dispose(): void {
		this.#unsubscribe?.();
		this.#unsubscribe = null;
	}

	#watchReducedMotion(): void {
		try {
			if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
			const mql = window.matchMedia("(prefers-reduced-motion: reduce)");
			this.reducedMotion = mql.matches;
			const handler = (event: MediaQueryListEvent) => {
				this.reducedMotion = event.matches;
			};
			if (typeof mql.addEventListener === "function") {
				mql.addEventListener("change", handler);
				this.#unsubscribe = () => mql.removeEventListener("change", handler);
			} else if (typeof mql.addListener === "function") {
				// Legacy fallback — older Safari.
				mql.addListener(handler);
				this.#unsubscribe = () => mql.removeListener(handler);
			}
		} catch {
			this.reducedMotion = false;
		}
	}
}

function readReducedMotion(): boolean {
	try {
		if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
		return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	} catch {
		return false;
	}
}

export const graphicsStore = new GraphicsStore();
