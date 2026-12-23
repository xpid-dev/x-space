/**
 * Live instrumentation for the enhanced-graphics animation surface (M5).
 *
 * The milestone's leak DoD is provable, not vibes: every `requestAnimationFrame`
 * loop and every tracked Web Animations API animation that starts here MUST be
 * mirrored by an end note on cancel/finish/unmount. The E2E suite asserts the
 * invariants through the test seam:
 *
 * - `rafLive` reads 1 while the enhanced backdrop runs, 0 in Classic/RM.
 * - `rafStarts === rafCancels` whenever `rafLive` is 0 (no orphaned loops).
 * - `waapiLive` returns to 0 after effects finish or the layer unmounts.
 *
 * Only the M5 surface is tracked (backdrop rAF + token flights/trails +
 * special effects). The baseline dice-pop flourish predates M5 and is
 * intentionally out of scope so Classic-mode stats stay comparable.
 */

export interface AnimationStats {
	/** Backdrop rAF loops running right now (0 classic, 1 enhanced). */
	readonly rafLive: number;
	/** Cumulative rAF loop starts since page load. */
	readonly rafStarts: number;
	/** Cumulative rAF loop cancels/stops since page load. */
	readonly rafCancels: number;
	/** Tracked WAAPI animations in flight right now. */
	readonly waapiLive: number;
}

let rafLive = 0;
let rafStarts = 0;
let rafCancels = 0;
let waapiLive = 0;

/** Records the start of a backdrop rAF loop. */
export function noteRafStart(): void {
	rafStarts += 1;
	rafLive += 1;
}

/** Records the stop (cancel/pause/teardown) of a backdrop rAF loop. */
export function noteRafEnd(): void {
	rafCancels += 1;
	rafLive -= 1;
}

/** Records the creation of a tracked WAAPI animation. */
export function noteWaapiStart(): void {
	waapiLive += 1;
}

/** Records the settle (finish OR cancel) of a tracked WAAPI animation. */
export function noteWaapiEnd(): void {
	waapiLive = Math.max(0, waapiLive - 1);
}

/** Snapshot for the test seam (never mutated in place). */
export function readAnimationStats(): AnimationStats {
	return { rafLive, rafStarts, rafCancels, waapiLive };
}
