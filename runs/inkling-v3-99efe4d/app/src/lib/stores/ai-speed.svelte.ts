import {
	AI_SPEED_DELAY_REDUCED,
	AI_SPEED_DELAYS,
	type AiSpeed,
	readAiSpeed,
	writeAiSpeed,
} from "./ai-speed";

function readReducedMotion(): boolean {
	try {
		if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
		return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	} catch {
		return false;
	}
}

/**
 * Reactive AI Speed state — the persisted pacing preference for the AI
 * controller. The reduced-motion kill-switch is a separate signal that
 * refreshes on every matchMedia change (instant stepping), so OS-level
 * changes take effect immediately with no match reset.
 */
class AiSpeedStore {
	/** The persisted preference (what the toggle shows). */
	speed = $state<AiSpeed>(readAiSpeed() ?? "normal");
	/** Live reduced-motion signal (OS-level, not the persisted preference). */
	reducedMotion = $state<boolean>(readReducedMotion());

	// Stepping is instant under reduced motion regardless of preference.
	get stepDelay(): number {
		if (this.reducedMotion) return AI_SPEED_DELAY_REDUCED;
		return AI_SPEED_DELAYS[this.speed];
	}

	setSpeed(speed: AiSpeed): void {
		this.speed = speed;
		writeAiSpeed(speed);
	}

	toggle(): void {
		this.setSpeed(this.speed === "normal" ? "fast" : "normal");
	}

	#unsubscribe: (() => void) | null = null;

	constructor() {
		this.#watchReducedMotion();
	}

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
				mql.addListener(handler);
				this.#unsubscribe = () => mql.removeListener(handler);
			}
		} catch {
			this.reducedMotion = false;
		}
	}
}

export const aiSpeedStore = new AiSpeedStore();
