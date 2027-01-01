import type { RollResult } from "$lib/engine/types.js";

/**
 * Timing budget (normal motion). Worst cases all sum <= 3.2s:
 *  - dice: 620 tumble + 140 settle = 760
 *  - flight: 12 steps x 160 = 1920, plus a 200ms arrival beat.
 *    Normal 12-step: 760 + 1920 + 200 = 2880 <= 3200.
 *  - Warp: 300ms beat replaces the arrival beat; worst case is 12 dice-steps
 *    then warp: 760 + 12*160 + 300 = 2980 <= 3200. Capture (450ms) replaces
 *    arrival: 760 + 12*160 + 450 = 3130 <= 3200.
 *  - Earth flyby runs concurrently with flight steps (no added time).
 * Reduced motion: every duration is 0 (instant settle).
 */
export const DICE_TUMBLE_MS = 620;
export const DICE_SETTLE_MS = 140;
export const STEP_MS = 160;
export const ARRIVAL_MS = 200;
export const WARP_MS = 300;
export const CAPTURE_MS = 450;

export function prefersReducedMotion(): boolean {
	return (
		typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
	);
}

/** Steps to play: each entry is a position to display, with the wait before it. */
export function planBeats(result: RollResult): { position: number; waitMs: number }[] {
	const beats: { position: number; waitMs: number }[] = [];
	result.path.forEach((pos, i) => {
		let wait = STEP_MS;
		if (i === 0) wait = STEP_MS; // first hop after dice settle
		if (result.warped && i === result.path.length - 1) wait = WARP_MS;
		beats.push({ position: pos, waitMs: wait });
	});
	return beats;
}

export function arrivalWaitMs(result: RollResult): number {
	if (result.warped || result.trapped) return result.trapped ? CAPTURE_MS : 0;
	return ARRIVAL_MS;
}
