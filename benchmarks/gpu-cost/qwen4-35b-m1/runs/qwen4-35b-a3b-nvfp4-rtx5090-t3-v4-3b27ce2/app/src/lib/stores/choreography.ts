/**
 * View-layer motion timing budgets (docs/DESIGN-BRIEF.md §5).
 * Engine stays synchronous; these numbers only pace the choreography queue.
 */

/** Worst-case single-turn ceiling (DESIGN-BRIEF §5 pacing guardrail). */
export const TURN_BUDGET_MS = 3200;

export const DICE_TUMBLE_MS = 650;
export const DICE_SETTLE_MS = 180;

/** Per-tile flight step: 160–220ms; long rolls scale toward the 160ms floor. */
export const STEP_MS_MAX = 220;
export const STEP_MS_MIN = 160;
export const FLIGHT_CAP_MS = 1920; // 12 tiles × 160ms floor

/** Arrival beat after the final hop (warp turns fold arrival into the shockwave). */
export const ARRIVAL_MS = 200;

/** Wormhole streak: scaled into the remaining budget, never below the floor. */
export const WARP_MS_MAX = 900;
export const WARP_MS_MIN = 450;

/** Black Hole capture spiral: scaled into the remaining budget. */
export const CAPTURE_MS_MAX = 800;
export const CAPTURE_MS_MIN = 400;

/** Earth flyby badge (runs concurrently with the pass — never gates the turn). */
export const EARTH_FX_MS = 700;

export function stepDuration(steps: number): number {
	if (steps <= 0) return STEP_MS_MIN;
	const scaled = Math.floor(FLIGHT_CAP_MS / steps);
	return Math.min(STEP_MS_MAX, Math.max(STEP_MS_MIN, scaled));
}

/**
 * Clamp a special-FX duration into the budget remaining after `elapsedMs`.
 * The turn ceiling always wins: the result never exceeds the remaining
 * budget (may be 0). Readability floors are honored by sizing preceding
 * beats — see `captureBeats` — never by overriding this clamp.
 */
export function fxDuration(elapsedMs: number, max: number): number {
	return Math.max(0, Math.min(max, TURN_BUDGET_MS - elapsedMs));
}

/**
 * Capture-beat sizing for the Black Hole spiral: the arrival pulse shrinks
 * (down to 0, never below) so the spiral keeps its CAPTURE_MS_MIN floor
 * inside the remaining turn budget. Invariant: arrival + spiral never
 * exceed TURN_BUDGET_MS for any reachable elapsed value.
 */
export function captureBeats(elapsedMs: number): { arrival: number; spiral: number } {
	const remaining = TURN_BUDGET_MS - elapsedMs;
	const arrival = Math.max(0, Math.min(ARRIVAL_MS, remaining - CAPTURE_MS_MIN));
	return { arrival, spiral: fxDuration(elapsedMs + arrival, CAPTURE_MS_MAX) };
}

export function clampDuration(ms: number, reducedMotion: boolean): number {
	return reducedMotion ? 0 : ms;
}
