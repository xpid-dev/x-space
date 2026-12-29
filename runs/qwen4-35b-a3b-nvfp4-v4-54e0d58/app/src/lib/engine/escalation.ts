/**
 * Deep Orbit Pressure — the transparent anti-stall escalation
 * (docs/5-milestone-polish.md §4).
 *
 * Balance simulations showed standard matches stalling: the Mission Grant
 * (+200 cr per lap) outpaces base rent curves once the board is developed,
 * so solvent crews can shuffle credits forever. Instead of a hidden round
 * cap or flipping the optional Turn Limit on, every rent on the board scales
 * with the round counter after a classic-economy grace period — documented
 * in Help, surfaced in the HUD, and shown in the Property Inspector. The
 * engine still has no turn cap: matches end only by elimination.
 */

/** Rounds of classic rent before pressure starts. */
export const PRESSURE_GRACE_ROUNDS = 10;
/** Rent multiplier added per round past the grace period. */
export const PRESSURE_STEP = 0.25;
/** Ceiling: pressure never exceeds 6× unescalated rent. */
export const PRESSURE_MAX = 6;

/** Rent multiplier for the given round (1 during the grace period). */
export function rentPressure(round: number): number {
	if (round <= PRESSURE_GRACE_ROUNDS) return 1;
	return Math.min(PRESSURE_MAX, 1 + (round - PRESSURE_GRACE_ROUNDS) * PRESSURE_STEP);
}
