import type { MoveRecord } from "$lib/engine/types";

export type SpecialMotion = "warp" | "capture";

/** View-only timing policy. The engine never depends on these values. */
export const MOTION_TIMING = {
	dice: 650,
	settle: 180,
	hop: 160,
	arrival: 180,
	warp: 800,
	capture: 800,
	earth: 700,
} as const;

export function specialDurationMs(special: SpecialMotion): number {
	return MOTION_TIMING[special];
}

export function warpFlightPath(move: MoveRecord): readonly number[] {
	if (!move.warp) throw new Error("A warp flight requires a warp record.");
	return [move.warp.from, ...move.warp.path];
}

/**
 * Total queued time for a roll. Ordinary rolls retain the 3200 ms ceiling.
 * Special rolls include a post-arrival portal/accretion beat and the complete
 * set-piece; their durations are never borrowed from the approach or arrival.
 */
export function worstCaseRollMs(pathLength: number, special: boolean): number {
	const specialMs = special ? specialDurationMs("warp") : 0;
	return (
		MOTION_TIMING.dice +
		MOTION_TIMING.settle +
		pathLength * MOTION_TIMING.hop +
		MOTION_TIMING.arrival +
		specialMs
	);
}
