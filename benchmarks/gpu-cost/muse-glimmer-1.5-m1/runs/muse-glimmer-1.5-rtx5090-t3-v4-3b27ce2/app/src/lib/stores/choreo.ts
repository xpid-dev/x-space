import type { RollResult } from "$lib/engine/types";

/**
 * Choreography budget (DESIGN-BRIEF §5). The Earth flyby is NOT part of the
 * sequential total: it runs concurrently with the flight/warp that passes
 * Earth, so its 600ms never adds to the turn length.
 *
 * Dice and arrival use the low ends of their spec ranges (650–850ms,
 * 180–250ms) so flight keeps the most time. A 160ms/tile floor is
 * mathematically incompatible with a 12-step warp/capture turn under the
 * 3.2s ceiling (650 + 180 + 650 + 12×160 = 3470ms), so warp/capture turns
 * take the largest per-tile interval the ceiling allows (≥130ms); plain
 * turns stay in the 160–200ms band.
 */
export const CHOREO = {
	diceMs: 650,
	arrivalMs: 180,
	warpMs: 650,
	captureMs: 600,
	flybyMs: 600,
	minPerTileMs: 130,
	maxPerTileMs: 200,
	maxMs: 3200,
} as const;

export interface ChoreoPlan {
	diceMs: number;
	perTileMs: number;
	warpMs: number;
	captureMs: number;
	arrivalMs: number;
	/** Concurrent with flight/warp; excluded from `totalMs`. */
	flybyMs: number;
	/** Sequential dice + flight + warp/capture + arrival. Always ≤ maxMs. */
	totalMs: number;
}

export function planChoreography(
	result: Pick<RollResult, "steps" | "wormhole" | "trapped">,
	reducedMotion: boolean,
): ChoreoPlan {
	if (reducedMotion) {
		return {
			diceMs: 0,
			perTileMs: 0,
			warpMs: 0,
			captureMs: 0,
			arrivalMs: 0,
			flybyMs: 0,
			totalMs: 0,
		};
	}
	const stepCount = result.steps.length;
	const warpMs = result.wormhole ? CHOREO.warpMs : 0;
	const captureMs = result.trapped && stepCount > 0 ? CHOREO.captureMs : 0;
	const fixedMs = CHOREO.diceMs + warpMs + captureMs + CHOREO.arrivalMs;
	// Largest interval the ceiling allows. The 130ms floor is kept whenever
	// the budget allows it (every reachable combo); it is never clamped up
	// past the ceiling for the unreachable warp+capture combination.
	const perTileMs =
		stepCount === 0
			? 0
			: Math.min(CHOREO.maxPerTileMs, Math.floor((CHOREO.maxMs - fixedMs) / stepCount));
	return {
		diceMs: CHOREO.diceMs,
		perTileMs,
		warpMs,
		captureMs,
		arrivalMs: CHOREO.arrivalMs,
		flybyMs: CHOREO.flybyMs,
		totalMs: fixedMs + stepCount * perTileMs,
	};
}
