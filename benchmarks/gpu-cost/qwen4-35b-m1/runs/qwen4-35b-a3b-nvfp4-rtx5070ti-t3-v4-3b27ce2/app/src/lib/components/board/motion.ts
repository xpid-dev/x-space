/**
 * Choreography timing budgets (view layer, pure math — DESIGN-BRIEF §5).
 *
 * Pacing contract:
 * - Normal turn (roll → tile-by-tile flight → arrival) is compressed to fit
 *   the ≤ 3200ms worst-case ceiling: hop duration is derived from the remaining
 *   budget and clamped into the readable 160–220ms per-tile band. Worst case
 *   (12 hops): 700 tumble + 200 hold + 12×175 + 200 arrival = exactly 3200ms.
 * - Wormhole warp (750–950ms band) and Black Hole capture (700–900ms band)
 *   are additive set-pieces: 12 hops at the 160ms floor plus either set-piece
 *   mathematically exceeds 3200ms, so those turns are exempt from the ceiling
 *   while every individual beat stays inside its own designed band.
 */

export const MOTION = {
	/** 3D dice tumble (band 650–850ms). */
	diceTumbleMs: 700,
	/** Brief settle hold before the ship departs (band 180–240ms). */
	diceHoldMs: 200,
	hopMinMs: 160,
	hopMaxMs: 220,
	/** Arrival pulse after the final hop (band 180–250ms). */
	arrivalMs: 200,
	/** Wormhole warp set-piece (band 750–950ms). */
	warpMs: 800,
	/** Black Hole capture spiral (band 700–900ms). */
	captureMs: 750,
	/** Earth flyby +200 CR badge drift (band 600–750ms, concurrent with arrival). */
	grantMs: 650,
	/** Worst-case single-turn ceiling for normal (non-warp/non-capture) turns. */
	worstCaseMs: 3200,
} as const;

export interface FlightTiming {
	/** Per-tile hop duration in ms, always within [hopMinMs, hopMaxMs]. */
	hopMs: number;
	/** Total choreography duration for the turn in ms. */
	totalMs: number;
}

function clamp(value: number, min: number, max: number): number {
	return Math.min(Math.max(value, min), max);
}

/**
 * Derive hop pacing for a flight of `steps` tiles (2–12).
 * Warp turns keep the same per-tile pacing; the wormhole beat is additive
 * (exempt from the ceiling — see module contract above).
 */
export function computeFlightTiming(steps: number, hasWarp: boolean): FlightTiming {
	const fixed = MOTION.diceTumbleMs + MOTION.diceHoldMs + MOTION.arrivalMs;
	const flightBudget = MOTION.worstCaseMs - fixed;
	const hopMs = clamp(
		Math.floor(flightBudget / Math.max(steps, 1)),
		MOTION.hopMinMs,
		MOTION.hopMaxMs,
	);
	const totalMs = fixed + steps * hopMs + (hasWarp ? MOTION.warpMs : 0);
	return { hopMs, totalMs };
}
