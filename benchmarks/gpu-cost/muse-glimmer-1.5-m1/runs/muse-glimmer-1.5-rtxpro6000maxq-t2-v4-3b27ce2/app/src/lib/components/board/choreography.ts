/**
 * Adaptive choreography pacing (view layer only, DESIGN-BRIEF §5).
 *
 * Fixed per-beat ranges cannot fit a 12-tile roll + warp inside the 3.2s
 * ceiling, so durations compress as the roll grows: long flights step faster
 * (still ≥160ms/tile) and warp/arrival beats shrink. Worst case:
 * dice 650 + settle 150 + 12×160 + warp 450 = 3170ms ≤ 3200ms.
 */
export interface ChoreographyPlan {
	diceMs: number;
	settleMs: number;
	stepMs: number;
	arrivalMs: number;
	warpMs: number;
	trappedMs: number;
}

export function planChoreography(
	roll: number,
	hasWarp: boolean,
	reducedMotion: boolean,
): ChoreographyPlan {
	if (reducedMotion) {
		return { diceMs: 0, settleMs: 0, stepMs: 0, arrivalMs: 0, warpMs: 0, trappedMs: 0 };
	}
	const steps = Math.min(Math.max(roll, 2), 12);
	const stepMs = steps >= 10 ? 160 : steps >= 7 ? 180 : 210;
	return {
		diceMs: steps >= 9 ? 650 : 750,
		settleMs: steps >= 9 ? 150 : 200,
		stepMs,
		arrivalMs: hasWarp ? 0 : 200,
		warpMs: hasWarp ? (steps >= 9 ? 450 : 800) : 0,
		trappedMs: 700,
	};
}
