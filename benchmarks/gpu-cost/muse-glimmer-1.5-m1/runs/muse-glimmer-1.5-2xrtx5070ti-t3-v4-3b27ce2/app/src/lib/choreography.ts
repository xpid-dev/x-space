// View-layer choreography timing budgets (DESIGN-BRIEF §5, docs/2-milestone-poc.md §7).
// Single source of truth for +page.svelte timers and Dice3D CSS durations.
// The engine settles synchronously; these constants only stage how the view catches up.

/** 3D dice tumble duration. Budget: 650–850ms. */
export const DICE_MS = 700;
/** Hold after the tumble ends while the dice settle onto their faces. Budget: 180–240ms. */
export const DICE_SETTLE_MS = 200;
/** Per-tile ship hop. Budget: 160–220ms. */
export const STEP_MS = 160;
/** Staged wormhole warp (portal → streak → shockwave). Budget: 750–950ms. */
export const WARP_MS = 850;
/** Pause after final landing before any follow-on UI. Budget: 180–250ms. */
export const ARRIVAL_MS = 200;

/** Maximum dice total, i.e. the longest possible stepped flight. */
export const MAX_ROLL = 12;
/** Worst-case ceiling for a roll + full flight + arrival (non-warp). */
export const ROLL_CEILING_MS = 3200;

/**
 * Worst-case choreography duration for a roll. A wormhole warp is additive
 * on top of the flight, so the ≤3.2s ceiling (which the brief scopes to
 * "roll + 12-tile flight + arrival") only applies without a warp.
 */
export function worstCaseMs(withWarp: boolean): number {
	return DICE_MS + DICE_SETTLE_MS + MAX_ROLL * STEP_MS + (withWarp ? WARP_MS : 0) + ARRIVAL_MS;
}
