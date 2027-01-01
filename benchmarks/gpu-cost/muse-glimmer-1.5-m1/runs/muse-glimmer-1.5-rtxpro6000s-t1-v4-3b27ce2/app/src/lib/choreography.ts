import { BOARD_SIZE, WORMHOLE_ALPHA_INDEX, WORMHOLE_BETA_INDEX } from "./engine/board";

/** Staged pacing budgets (DESIGN-BRIEF §5). */
export const CHOREO = {
	diceTumbleMs: 650,
	diceSettleMs: 120,
	arrivalMs: 150,
	warpMs: 500,
	captureMs: 450,
} as const;

/** Hard ceiling for one full roll + flight + arrival (DESIGN-BRIEF §5 guardrail). */
export const MAX_TURN_MS = 3200;

export type SpecialBeat = "warp" | "capture";

export interface FlightTimings {
	/** Dice tumble + settle hold. */
	diceMs: number;
	/** Per-tile hop duration, compressed only when a special beat would breach the ceiling. */
	stepMs: number;
	/** Warp/capture beat duration (0 when there is no special). */
	specialMs: number;
	/** Arrival beat after the final landing. */
	arrivalMs: number;
}

/**
 * Budget-aware timing: dice + steps + special + arrival is guaranteed ≤ MAX_TURN_MS
 * for every roll 2..12. Plain flights keep the full 190ms/tile pace; only a
 * max-length warp/capture flight compresses steps (to ≥140ms) so the special
 * beat keeps its staged duration instead of being stacked on top of the ceiling.
 */
export function timingFor(steps: number, special?: SpecialBeat): FlightTimings {
	const diceMs = CHOREO.diceTumbleMs + CHOREO.diceSettleMs;
	const specialMs =
		special === "warp" ? CHOREO.warpMs : special === "capture" ? CHOREO.captureMs : 0;
	const room = MAX_TURN_MS - diceMs - specialMs - CHOREO.arrivalMs;
	const stepMs = Math.min(190, Math.floor(room / Math.max(1, steps)));
	return { diceMs, stepMs, specialMs, arrivalMs: CHOREO.arrivalMs };
}

export interface FlightPlan {
	/** Tiles stepped one-by-one, including the dice landing (wormhole entry if warping). */
	steps: number[];
	/** Set when the dice landing is a wormhole and the ship warps to `final` after a pause. */
	warpEntry?: number;
	capture: boolean;
}

export function planFlight(pre: number, roll: number, final: number): FlightPlan {
	const diceLanding = (pre + roll) % BOARD_SIZE;
	const steps: number[] = [];
	for (let i = 1; i <= roll; i++) steps.push((pre + i) % BOARD_SIZE);
	const warping =
		final !== diceLanding &&
		(diceLanding === WORMHOLE_ALPHA_INDEX || diceLanding === WORMHOLE_BETA_INDEX);
	return {
		steps,
		...(warping ? { warpEntry: diceLanding } : {}),
		capture: final === 14,
	};
}

/** A staged visual effect currently playing on one ship token (view-layer only). */
export interface FlightFx {
	playerId: number;
	kind: "hop" | "warp" | "warp-arrive" | "capture";
	/** Monotonic key so the same kind replays on every hop/beat. */
	key: number;
	/** Duration the effect runs (matches the wait that gates it). */
	ms: number;
	/** Bank direction for hops, derived from the tile side being travelled. */
	bankDeg?: number;
}

/** Cube rotation (rotateX, rotateY) that brings a die face to the front. */
export const FACE_ORIENTATIONS: Record<number, { x: number; y: number }> = {
	1: { x: 0, y: 0 },
	2: { x: -90, y: 0 },
	3: { x: 0, y: -90 },
	4: { x: 0, y: 90 },
	5: { x: 90, y: 0 },
	6: { x: 0, y: 180 },
};

export function nearestSpin(current: number, target: number, minExtraTurns = 2): number {
	const base = target + Math.ceil((current - target) / 360) * 360;
	return base + minExtraTurns * 360;
}
