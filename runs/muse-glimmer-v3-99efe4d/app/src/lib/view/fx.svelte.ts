/**
 * Reactive transient-effect state for enhanced movement (Milestone 5).
 *
 * View-layer only: the engine has already settled when `beginRoll` runs.
 * Warp/flyby flashes expire on a single timeout guarded by a monotonic
 * sequence number (a newer roll invalidates an older expiry); trails are
 * rebuilt per roll and cleared on new match / resume. `destroy()` clears
 * the pending timeout so unmount can never fire into a dead view.
 */

import type { RollResult } from "$lib/engine/types";
import { appendTrail, type FlybyFx, FX_DURATION_MS, fxFromResult, type WarpFx } from "./fx";

export class EffectsState {
	warp = $state<WarpFx | null>(null);
	flyby = $state<FlybyFx | null>(null);
	/** Stepped tiles per player id, most recent last, capped per roll. */
	trail = $state<Record<number, number[]>>({});

	private seq = 0;
	private timer: ReturnType<typeof setTimeout> | null = null;

	beginRoll(result: RollResult): void {
		this.seq += 1;
		const derived = fxFromResult(result, this.seq);
		this.warp = derived.warp;
		this.flyby = derived.flyby;
		// A new roll replaces the previous voyage's trail.
		this.trail = {};
		this.clearTimer();
		if (this.warp || this.flyby) {
			const seq = this.seq;
			this.timer = setTimeout(() => {
				if (this.seq === seq) {
					this.warp = null;
					this.flyby = null;
				}
				this.timer = null;
			}, FX_DURATION_MS);
		}
	}

	noteStep(playerId: number, spaceIndex: number): void {
		this.trail = appendTrail(this.trail, playerId, spaceIndex);
	}

	/** Clear only the transient flashes (e.g. toggling back to Classic). */
	clearTransient(): void {
		this.clearTimer();
		this.warp = null;
		this.flyby = null;
	}

	/** Clear everything — new match, resume, or teardown. */
	reset(): void {
		this.clearTransient();
		this.trail = {};
	}

	destroy(): void {
		this.clearTimer();
	}

	private clearTimer(): void {
		if (this.timer) {
			clearTimeout(this.timer);
			this.timer = null;
		}
	}
}
