/**
 * Leak-free single-timeout AI turn controller (view layer only).
 *
 * Owns exactly one pending `setTimeout` at a time. `schedule` replaces
 * any pending step (so an `$effect` that re-fires on state churn never
 * stacks timers); `cancel` clears the timer and bumps a generation
 * counter so a callback already queued can never fire after
 * start/resume/discard/Victory→setup/unmount. `destroy` is the
 * onDestroy hook.
 */

export class AiTurnController {
	private timer: ReturnType<typeof setTimeout> | null = null;
	private generation = 0;

	/** Schedule the next AI step; replaces any previously scheduled step. */
	schedule(delay: number, run: () => void): void {
		this.cancel();
		const gen = this.generation;
		this.timer = setTimeout(() => {
			if (gen === this.generation) run();
		}, delay);
	}

	/** Drop any pending step; stale callbacks become no-ops. */
	cancel(): void {
		if (this.timer !== null) {
			clearTimeout(this.timer);
			this.timer = null;
		}
		this.generation += 1;
	}

	destroy(): void {
		this.cancel();
	}

	get pending(): boolean {
		return this.timer !== null;
	}
}
