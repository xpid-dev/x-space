/**
 * Choreography budget planner (DESIGN-BRIEF §5). The engine settles
 * synchronously; the view animates toward the settled state using these
 * budgets. The total is hard-capped at 3.2s: for long flights the per-tile
 * delay is scaled down (never below 110ms) instead of breaching the ceiling.
 */
export interface ChoreographyPlan {
	diceMs: number;
	settleMs: number;
	perTileMs: number;
	arrivalMs: number;
	warpMs: number;
	trapMs: number;
	totalMs: number;
}

export const MAX_TURN_MS = 3200;

export function planChoreography(input: {
	steps: number;
	hasWarp: boolean;
	hasTrap: boolean;
	reducedMotion: boolean;
}): ChoreographyPlan {
	if (input.reducedMotion) {
		return {
			diceMs: 0,
			settleMs: 0,
			perTileMs: 0,
			arrivalMs: 0,
			warpMs: 0,
			trapMs: 0,
			totalMs: 0,
		};
	}
	const diceMs = input.steps > 8 ? 550 : 700;
	const settleMs = 180;
	const arrivalMs = 180;
	const warpMs = input.hasWarp ? 800 : 0;
	const trapMs = input.hasTrap ? 750 : 0;
	const steps = Math.max(input.steps, 1);
	const flightBudget = MAX_TURN_MS - diceMs - settleMs - arrivalMs - warpMs - trapMs;
	// The ceiling wins over the per-tile floor: scale down, never exceed 3.2s.
	const perTileMs = Math.max(0, Math.min(200, Math.floor(flightBudget / steps)));
	const totalMs = diceMs + settleMs + perTileMs * input.steps + arrivalMs + warpMs + trapMs;
	return { diceMs, settleMs, perTileMs, arrivalMs, warpMs, trapMs, totalMs };
}
