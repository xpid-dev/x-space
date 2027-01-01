import type { LastMove } from "$lib/engine/types";

/**
 * Timing allocation for one roll's choreography (DESIGN-BRIEF §5).
 * Per-tile flight is never compressed below 160ms (the readable hop
 * interval). When a long flight stacks with a warp / Black Hole capture
 * beat, the single dice, special-beat and arrival durations compress
 * instead, so dice + flight + special + arrival stays ≤ 3.2s in the
 * worst case (12 steps with a warp or capture).
 */
export interface ChoreographyPlan {
	diceMs: number;
	perTileMs: number;
	warpMs: number;
	captureMs: number;
	arrivalMs: number;
	/** Number of forward steps to animate (0 for trapped-stay). */
	steps: number;
}

export const TOTAL_BUDGET_MS = 3200;
export const DICE_MS = 720;
export const ARRIVAL_MS = 200;
export const WARP_MS = 800;
export const CAPTURE_MS = 800;
export const PER_TILE_MIN_MS = 160;
export const PER_TILE_MAX_MS = 190;

/** Floors for the compressible beats, used only in extreme (12-step + special) plans. */
const DICE_FLOOR_MS = 480;
const SPECIAL_FLOOR_MS = 400;
const ARRIVAL_FLOOR_MS = 160;

function sumDice(dice: readonly [number, number]): number {
	const [d1, d2] = dice;
	return d1 + d2;
}

export function planChoreography(lastMove: LastMove, reducedMotion: boolean): ChoreographyPlan {
	if (reducedMotion) {
		return { diceMs: 0, perTileMs: 0, warpMs: 0, captureMs: 0, arrivalMs: 0, steps: 0 };
	}
	const steps =
		lastMove.outcome === "trapped-stay" || lastMove.dice === null ? 0 : sumDice(lastMove.dice);
	let diceMs = DICE_MS;
	let warpMs = lastMove.warpedFrom !== null ? WARP_MS : 0;
	let captureMs = lastMove.outcome === "captured" ? CAPTURE_MS : 0;
	let arrivalMs = ARRIVAL_MS;

	if (steps === 0) {
		return { diceMs, perTileMs: 0, warpMs: 0, captureMs: 0, arrivalMs, steps };
	}

	const naturalPerTile = Math.floor(
		(TOTAL_BUDGET_MS - (diceMs + warpMs + captureMs + arrivalMs)) / steps,
	);
	if (naturalPerTile >= PER_TILE_MIN_MS) {
		return {
			diceMs,
			perTileMs: Math.min(PER_TILE_MAX_MS, naturalPerTile),
			warpMs,
			captureMs,
			arrivalMs,
			steps,
		};
	}

	// Flight would dip below 160ms/tile: hold per-tile at the floor and
	// compress the special beat first, then the dice tumble, then arrival.
	let excess = diceMs + warpMs + captureMs + arrivalMs + steps * PER_TILE_MIN_MS - TOTAL_BUDGET_MS;
	const shrink = (current: number, floor: number): number => {
		const cut = Math.min(excess, current - floor);
		excess -= cut;
		return current - cut;
	};
	if (warpMs > 0) warpMs = shrink(warpMs, SPECIAL_FLOOR_MS);
	if (captureMs > 0) captureMs = shrink(captureMs, SPECIAL_FLOOR_MS);
	diceMs = shrink(diceMs, DICE_FLOOR_MS);
	arrivalMs = shrink(arrivalMs, ARRIVAL_FLOOR_MS);
	return { diceMs, perTileMs: PER_TILE_MIN_MS, warpMs, captureMs, arrivalMs, steps };
}

export function planTotalMs(plan: ChoreographyPlan): number {
	return plan.diceMs + plan.perTileMs * plan.steps + plan.warpMs + plan.captureMs + plan.arrivalMs;
}
