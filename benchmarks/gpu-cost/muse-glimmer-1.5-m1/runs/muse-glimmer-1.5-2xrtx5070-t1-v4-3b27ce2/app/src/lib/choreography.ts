/**
 * Choreography pacing budget (DESIGN-BRIEF §5).
 *
 * The view animates toward the already-settled engine state; these constants
 * are the single source of truth shared by `+page.svelte` and its tests.
 * The worst case is a 12-dice roll whose landing space is a wormhole: the
 * engine's `lastMove.path` then holds 12 stepped spaces plus the warp
 * destination (13 entries). The budget must stay <= 3.2s for that case,
 * with margin for timer overhead.
 */
export const DICE_TUMBLE_MS = 650;
export const STEP_MS = 160;
export const WARP_BEAT_MS = 200;
export const ARRIVAL_MS = 180;
export const CAPTURE_BEAT_MS = 150;

/** Largest possible dice total (6 + 6). */
export const MAX_DICE_TOTAL = 12;
/** Largest possible `lastMove.path`: MAX_DICE_TOTAL steps + 1 warp destination. */
export const MAX_PATH_ENTRIES = MAX_DICE_TOTAL + 1;

/** Worst-case normal-motion roll: dice tumble + warp path + warp beat + arrival. */
export function worstCaseRollMs(): number {
	return DICE_TUMBLE_MS + MAX_PATH_ENTRIES * STEP_MS + WARP_BEAT_MS + ARRIVAL_MS;
}

/** Worst-case trapped landing: dice tumble + 12 steps + arrival + capture beat. */
export function worstCaseTrappedMs(): number {
	return DICE_TUMBLE_MS + MAX_DICE_TOTAL * STEP_MS + ARRIVAL_MS + CAPTURE_BEAT_MS;
}
