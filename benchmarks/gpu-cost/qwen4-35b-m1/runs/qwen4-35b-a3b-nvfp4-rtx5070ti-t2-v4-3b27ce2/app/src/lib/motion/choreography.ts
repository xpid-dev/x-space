/**
 * View-layer choreography planner (pure TypeScript, no DOM).
 *
 * Timing budgets come from docs/DESIGN-BRIEF.md §5:
 *   dice tumble 650–850ms · settle hold 180–240ms · hop 160–220ms/tile ·
 *   arrival 180–250ms · warp 750–950ms · capture 700–900ms · Earth flyby
 *   600–750ms (concurrent) — worst-case single turn ≤ 3200ms.
 *
 * Reconciling "160–220ms/tile" with the ≤3.2s ceiling: dice/settle/arrival
 * shrink toward their lower bounds as the step count grows, and the per-hop
 * duration scales within its band. The only combined worst case that can
 * slightly exceed 3.2s is a long flight landing on a warp/capture special
 * (documented accepted deviation: hops floor at 150ms there).
 */
import { BLACK_HOLE_INDEX } from "$lib/engine/board";
import { BOARD_SIZE } from "$lib/engine/types";

export type SpecialBeat = "none" | "warp" | "capture" | "hold" | "fuelBurn";

export interface TurnMotionPlan {
	/** 0 when reduced motion collapses everything to instant updates. */
	diceMs: number;
	settleMs: number;
	hopMs: number;
	arrivalMs: number;
	warpMs: number;
	captureMs: number;
	earthFxMs: number;
	reduced: boolean;
}

export const MOTION_BUDGET_MS = 3200;

/** Stationary beats (Event Horizon hold / auto fuel burn): the dice still
 *  tumble at the lower bounds of the pacing bands so the turn never blinks. */
const STATIONARY_DICE_MS = 720;
const STATIONARY_SETTLE_MS = 200;
const STATIONARY_ARRIVAL_MS = 220;

const WARP_MS = 850;
const CAPTURE_MS = 800;
const EARTH_FX_MS = 700;

function clamp(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value));
}

export function planTurnMotion(
	steps: number,
	special: SpecialBeat,
	reduced: boolean,
): TurnMotionPlan {
	if (reduced) {
		return {
			diceMs: 0,
			settleMs: 0,
			hopMs: 0,
			arrivalMs: 0,
			warpMs: 0,
			captureMs: 0,
			earthFxMs: 0,
			reduced: true,
		};
	}

	if (steps <= 0) {
		// Stationary beat: no flight, but the tumble/settle/arrival pacing holds.
		return {
			diceMs: STATIONARY_DICE_MS,
			settleMs: STATIONARY_SETTLE_MS,
			hopMs: 0,
			arrivalMs: STATIONARY_ARRIVAL_MS,
			warpMs: 0,
			captureMs: 0,
			earthFxMs: 0,
			reduced: false,
		};
	}

	// Longer flights pull dice/settle/arrival toward their lower bounds.
	const diceMs = steps >= 10 ? 660 : steps >= 7 ? 720 : 800;
	const settleMs = steps >= 10 ? 180 : steps >= 7 ? 200 : 230;
	const arrivalMs = steps >= 10 ? 180 : 220;
	const specialMs = special === "warp" ? WARP_MS : special === "capture" ? CAPTURE_MS : 0;

	const flightBudget = MOTION_BUDGET_MS - diceMs - settleMs - arrivalMs - specialMs;
	const hopFloor = special === "none" ? 160 : 150;
	const hopMs = clamp(Math.floor(flightBudget / steps), hopFloor, 220);

	return {
		diceMs,
		settleMs,
		hopMs,
		arrivalMs,
		warpMs: WARP_MS,
		captureMs: CAPTURE_MS,
		earthFxMs: EARTH_FX_MS,
		reduced: false,
	};
}

export interface RollTurnPlan extends TurnMotionPlan {
	special: SpecialBeat;
	/** Tile-by-tile hops the ship flies this turn (0 for stationary beats). */
	steps: number;
	/** 1-based hop index at which the Earth flyby fires, if the pass happens. */
	earthHop: number | null;
}

/**
 * Maps a settled engine turn (before → after) onto view choreography. Pure:
 * the engine decides outcomes, this only plans the beats. The two "freed
 * from the Black Hole" outcomes are distinct engine results and must never
 * be conflated:
 * - doubles escape: the ship is freed and flies `total` hops under normal
 *   rules (warp detection applies to the escape move as well);
 * - third-trapped-turn auto burn: fuel is consumed (−50 CR) and the ship is
 *   freed *in place* — position unchanged at the Black Hole, so the plan is
 *   a stationary fuel-burn beat with zero hops.
 */
export function planRollMotion(
	before: { position: number; inBlackHole: boolean },
	after: { position: number; inBlackHole: boolean },
	total: number,
	reduced: boolean,
): RollTurnPlan {
	const baseTarget = (before.position + total) % BOARD_SIZE;
	let special: SpecialBeat = "none";
	let steps = total;
	if (before.inBlackHole) {
		if (after.inBlackHole) {
			// Trapped turns 1–2: the ship drifts in place, no fuel burned.
			special = "hold";
			steps = 0;
		} else if (after.position === before.position) {
			// Third trapped turn: fuel auto-burned, ship freed in place.
			special = "fuelBurn";
			steps = 0;
		} else if (after.position !== baseTarget) {
			// Freed by doubles and the escape move warped.
			special = "warp";
		}
	} else if (after.position !== baseTarget) {
		special = "warp";
	} else if (after.inBlackHole && baseTarget === BLACK_HOLE_INDEX) {
		special = "capture";
	}
	const earthHop =
		steps > 0 && before.position + total >= BOARD_SIZE ? BOARD_SIZE - before.position : null;
	return { ...planTurnMotion(steps, special, reduced), special, steps, earthHop };
}

export function prefersReducedMotion(): boolean {
	if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
		return false;
	}
	return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
