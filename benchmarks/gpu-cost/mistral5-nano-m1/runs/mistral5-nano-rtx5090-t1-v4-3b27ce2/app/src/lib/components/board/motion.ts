import type { MoveRecord } from "$lib/engine/types";

export type MotionKind = "dice" | "settle" | "flight" | "warp" | "capture" | "arrival" | "settled";
export type SpecialBeat = "none" | "warp" | "capture";

export const MOTION = {
	dice: 650,
	settle: 180,
	hop: 160,
	arrival: 180,
	warp: 750,
	capture: 700,
	earth: 600,
} as const;

export function canPresentMove(motionKind: MotionKind, busy: boolean): boolean {
	return !busy && motionKind === "settled";
}

/** Earth is the only tile that can display the flyby pulse and grant badge. */
export function earthPulseForTile(index: number, pulse: boolean): boolean {
	return pulse && index === 0;
}

export function specialForMove(
	move: Pick<MoveRecord, "warp" | "captured" | "normalPath"> | null,
): SpecialBeat {
	if (!move) return "none";
	if (move.warp) return "warp";
	return move.captured && move.normalPath.length > 0 ? "capture" : "none";
}

export interface TurnTiming {
	diceEnd: number;
	movementStart: number;
	finalHopStart: number;
	finalHopEnd: number;
	specialStart: number | null;
	specialEnd: number | null;
	arrivalStart: number;
	end: number;
}

/**
 * The dice recoil overlaps the first hop. A special beat owns the final
 * approach and its arrival pulse overlaps the effect's final 180ms, keeping
 * the complete turn below the 3.2s ceiling without negative animation delays.
 */
export function planTurn(
	pathLength: number,
	special: SpecialBeat = "none",
	includeDice = true,
	earth = false,
): TurnTiming {
	if (!Number.isInteger(pathLength) || pathLength < 0) {
		throw new RangeError("Path length must be a non-negative integer");
	}
	const diceEnd = includeDice ? MOTION.dice : 0;
	const movementStart = diceEnd;
	if (pathLength === 0) {
		const end = movementStart + (includeDice ? MOTION.settle : 0);
		return {
			diceEnd,
			movementStart,
			finalHopStart: movementStart,
			finalHopEnd: movementStart,
			specialStart: null,
			specialEnd: null,
			arrivalStart: end,
			end,
		};
	}

	const finalHopStart = movementStart + (pathLength - 1) * MOTION.hop;
	const finalHopEnd = finalHopStart + MOTION.hop;
	const earthEnd = earth ? finalHopStart + MOTION.earth : 0;
	if (special === "none") {
		const arrivalStart = finalHopEnd;
		return {
			diceEnd,
			movementStart,
			finalHopStart,
			finalHopEnd,
			specialStart: null,
			specialEnd: null,
			arrivalStart,
			end: Math.max(arrivalStart + MOTION.arrival, earthEnd),
		};
	}

	const specialStart = finalHopStart;
	const specialEnd = specialStart + MOTION[special];
	const arrivalStart = specialEnd - MOTION.arrival;
	return {
		diceEnd,
		movementStart,
		finalHopStart,
		finalHopEnd,
		specialStart,
		specialEnd,
		arrivalStart,
		end: Math.max(specialEnd, earthEnd),
	};
}

export function turnMotionBudget(
	pathLength: number,
	special: SpecialBeat = "none",
	earth = false,
	includeDice = true,
): number {
	return planTurn(pathLength, special, includeDice, earth).end;
}

function worstCaseMotion(): number {
	let worst = 0;
	for (let pathLength = 1; pathLength <= 12; pathLength += 1) {
		for (const special of ["none", "warp", "capture"] as const) {
			worst = Math.max(
				worst,
				turnMotionBudget(pathLength, special),
				turnMotionBudget(pathLength, special, true),
				turnMotionBudget(pathLength, special, false, false),
				turnMotionBudget(pathLength, special, true, false),
			);
		}
	}
	return worst;
}

export const WORST_CASE_MOTION = worstCaseMotion();
