/**
 * Turn choreography timing planner — pure math, unit-tested.
 *
 * Reconciles the DESIGN-BRIEF §5 beat budgets with the hard ≤3.2s
 * worst-case single-turn ceiling (AGENTS.md / DESIGN-BRIEF §5 guardrail):
 *
 *  - Dice settle hold (180–240ms) OVERLAPS the flight start (the total badge
 *    locks in while the ship lifts off) → zero serial cost.
 *  - Wormhole/capture beats REPLACE the arrival beat; the warp portal opens
 *    during the landing pulse (200ms overlap), the capture spiral replaces
 *    the final hop + arrival entirely.
 *  - Long flights compress per-tile duration within the 160–220ms band:
 *    tileMs = clamp(floor(flightBudget / steps), 160, 200).
 *
 * Worst cases with these constants (all ≤ 3200ms, reachable domain 2d6 ≤ 12):
 *  - 12 tiles, plain move:   720 + 12×190 + 200          = 3200
 *  - 12 tiles + warp (→21):  650 + 12×162 + (800−200)    = 3194
 *  - 12 tiles + capture:     650 + 11×163 + 750          = 3193
 *  - Roll of 7 (brief example): flight 7×200 = 1400ms ≈ 1.2–1.5s ✓
 *
 * Defensive fallback: steps > 12 are unreachable with 2d6 (a future card
 * effect could introduce them); the planner then pins tileMs to the readable
 * floor instead of silently shrinking beats below their briefed bands.
 */

/** Hard worst-case ceiling for one rolled turn (DESIGN-BRIEF §5). */
export const TURN_BUDGET_MS = 3200;

/** Dice tumble durations (brief band 650–850ms); compressed when a special
 *  terminal beat is present so the whole turn still fits the ceiling. */
export const DICE_TUMBLE_MS = 720;
export const DICE_TUMBLE_COMPRESSED_MS = 650;

/** Per-tile flight band (brief: 160–220ms/tile). */
export const TILE_MS_BASE = 200;
export const TILE_MS_MIN = 160;

/** Arrival beat after the final landing (brief band 180–250ms). */
export const ARRIVAL_MS = 200;

/** Wormhole warp beat total (brief band 750–950ms); portal-open overlaps the
 *  landing pulse, so only the remainder is serial. */
export const WARP_MS = 800;
export const WARP_OVERLAP_MS = 200;

/** Black Hole capture spiral (brief band 700–900ms); replaces final hop + arrival. */
export const CAPTURE_MS = 750;

export type TurnKind = "move" | "warp" | "capture";

export interface TurnTiming {
	/** Dice tumble duration actually used. */
	diceMs: number;
	/** Per-tile flight duration (0 when no hops animate). */
	tileMs: number;
	/** Normal hops animated before the terminal beat. */
	steps: number;
	/** Serial terminal beat: arrival | warp remainder | capture spiral. */
	terminalMs: number;
	/** diceMs + steps×tileMs + terminalMs. Always ≤ TURN_BUDGET_MS. */
	totalMs: number;
}

export function planTurnTiming(steps: number, kind: TurnKind): TurnTiming {
	const compressed = kind !== "move";
	const diceMs = compressed ? DICE_TUMBLE_COMPRESSED_MS : DICE_TUMBLE_MS;

	// Capture spiral replaces the final hop + arrival beat.
	const animatedSteps = kind === "capture" ? Math.max(0, steps - 1) : steps;

	let terminalMs: number;
	if (kind === "warp") terminalMs = WARP_MS - WARP_OVERLAP_MS;
	else if (kind === "capture") terminalMs = CAPTURE_MS;
	else terminalMs = ARRIVAL_MS;

	const flightBudget = TURN_BUDGET_MS - diceMs - terminalMs;
	const tileMs =
		animatedSteps === 0
			? 0
			: Math.min(TILE_MS_BASE, Math.max(TILE_MS_MIN, Math.floor(flightBudget / animatedSteps)));

	return {
		diceMs,
		tileMs,
		steps: animatedSteps,
		terminalMs,
		totalMs: diceMs + animatedSteps * tileMs + terminalMs,
	};
}

/** Map a settled RollOutcome to its choreography kind. A trapped-but-stayed
 *  turn (empty path) is a plain dice beat with a lock pulse, not a spiral. */
export function turnKindFor(outcome: {
	warped: boolean;
	trapped: boolean;
	path: readonly number[];
}): TurnKind {
	if (outcome.warped) return "warp";
	if (outcome.trapped && outcome.path.length > 0) return "capture";
	return "move";
}
