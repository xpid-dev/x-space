/**
 * StarfieldLoop — the requestAnimationFrame lifecycle for the enhanced
 * backdrop, with a testable seam.
 *
 * The component supplies a `draw(time)` callback; the loop owns:
 *  - one pending frame at a time (never a storm of overlapping rAF calls),
 *  - pausing on `visibilitychange` (and while the document is hidden),
 *  - full teardown: `destroy()` cancels the pending frame and removes the
 *    visibility listener — no runaway loops, no orphan listeners.
 *
 * Everything injectable (harness, visibility watcher) so node tests can
 * assert exact cancellation behaviour with a fake frame pump.
 */

export interface StarLoopHarness {
	requestFrame(cb: (time: number) => void): number;
	cancelFrame(id: number): void;
	/** Live visibility — `true` means the document is hidden and the loop is paused. */
	isHidden(): boolean;
	/** Subscribe to visibility changes; returns an unsubscribe function. */
	onVisibilityChange(cb: () => void): () => void;
}

/** Default harness against the real browser environment (window + document). */
export function browserHarness(): StarLoopHarness {
	return {
		requestFrame: (cb) => window.requestAnimationFrame(cb),
		cancelFrame: (id) => window.cancelAnimationFrame(id),
		isHidden: () => document.hidden,
		onVisibilityChange: (cb) => {
			document.addEventListener("visibilitychange", cb);
			return () => document.removeEventListener("visibilitychange", cb);
		},
	};
}

export class StarfieldLoop {
	#harness: StarLoopHarness;
	#rafId: number | null = null;
	#draw: ((time: number) => void) | null = null;
	#unsubscribe: (() => void) | null = null;
	#destroyed = false;

	/** Pending frame count — 0 or 1. Test seam: must never grow past 1. */
	activeCount = 0;

	constructor(harness: StarLoopHarness) {
		this.#harness = harness;
	}

	/** True while the loop owns the canvas. */
	get isActive(): boolean {
		return !this.#destroyed && this.#draw !== null;
	}

	/** Begin the loop (idempotent). */
	start(draw: (time: number) => void): void {
		if (this.#destroyed || this.#draw !== null) return;
		this.#draw = draw;
		this.#unsubscribe = this.#harness.onVisibilityChange(() => this.#onVisibility());
		this.#schedule();
	}

	/** Stop scheduling frames and remove the listener (idempotent). */
	stop(): void {
		this.#cancel();
		this.#draw = null;
		if (this.#unsubscribe) {
			this.#unsubscribe();
			this.#unsubscribe = null;
		}
	}

	/** Full teardown — no further frames will be scheduled. */
	destroy(): void {
		this.#destroyed = true;
		this.stop();
	}

	#onVisibility(): void {
		if (this.#harness.isHidden()) {
			this.#cancel();
		} else {
			this.#schedule();
		}
	}

	#schedule(): void {
		if (this.#draw === null || this.#destroyed) return;
		if (this.#harness.isHidden()) return; // stay paused until visible
		if (this.#rafId !== null) return; // exactly one pending frame
		this.activeCount = 1;
		this.#rafId = this.#harness.requestFrame((time) => {
			this.#rafId = null;
			this.activeCount = 0;
			if (this.#destroyed || this.#harness.isHidden() || this.#draw === null) return;
			this.#draw(time);
			this.#schedule();
		});
	}

	#cancel(): void {
		if (this.#rafId === null) {
			this.activeCount = 0;
			return;
		}
		this.#harness.cancelFrame(this.#rafId);
		this.#rafId = null;
		this.activeCount = 0;
	}
}
