/** Pure timing budget for one roll's choreography (view-layer only).
 *
 *  Hard invariant (DESIGN-BRIEF §5): dice tumble + tile-by-tile flight
 *  (including any Wormhole warp hop) + arrival beat ≤ 3200ms. The warp
 *  hop is therefore allocated *inside* the flight budget, weighted
 *  3× a normal step — never a fixed wait added on top of a budget that
 *  was already spent on dice steps. Flooring each duration only ever
 *  shortens the total, so the ceiling holds for every path shape. */

export const CHOREOGRAPHY_CEILING_MS = 3200;
export const DICE_MS = 900; // 700ms tumble + 200ms settle hold
export const ARRIVAL_MS = 220;
export const MAX_STEP_MS = 220;
export const WARP_WEIGHT = 3;

const FLIGHT_BUDGET_MS = CHOREOGRAPHY_CEILING_MS - DICE_MS - ARRIVAL_MS;

export interface WarpHop {
	from: number;
	to: number;
}

/** One duration per entry of a RollOutcome.path, in path order.
 *  The warp hop is the final hop, arriving at warp.to from warp.from. */
export function flightDurations(path: readonly number[], warp?: WarpHop): number[] {
	if (path.length === 0) return [];
	const warpIndex =
		warp === undefined
			? -1
			: path.findIndex((step, i) => i > 0 && step === warp.to && path[i - 1] === warp.from);
	const diceSteps = warpIndex === -1 ? path.length : path.length - 1;
	const unit = Math.min(
		MAX_STEP_MS,
		FLIGHT_BUDGET_MS / (diceSteps + (warpIndex === -1 ? 0 : WARP_WEIGHT)),
	);
	const stepMs = Math.floor(unit);
	const warpMs = warpIndex === -1 ? 0 : Math.floor(WARP_WEIGHT * unit);
	return path.map((_, i) => (i === warpIndex ? warpMs : stepMs));
}

export function choreographyTotalMs(path: readonly number[], warp?: WarpHop): number {
	return DICE_MS + flightDurations(path, warp).reduce((sum, ms) => sum + ms, 0) + ARRIVAL_MS;
}
