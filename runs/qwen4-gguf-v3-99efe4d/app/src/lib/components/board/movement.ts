/**
 * Movement flight timing (M5) — the single source of truth shared by the
 * board's token animation and the effects layer, so hyperspace streaks,
 * vortex rings, and flyby badges fire exactly when the ship settles.
 *
 * The flight is a flat keyframe list: the dice walk contributes 2 intervals
 * per stepped tile, a wormhole warp 4, a card jump 4 — and one shared
 * duration covers the whole sequence (the M1 formula, unchanged).
 */

/** Total flight duration in ms (M1 formula — never rescale it lightly). */
export function moveDurationMs(pathLength: number, warp: boolean, cardJump: boolean): number {
	const legs = 1 + (warp ? 2 : 0) + (cardJump ? 2 : 0);
	return Math.min(1400, 150 * (pathLength + legs));
}

/**
 * When the dice walk leg ends in ms — the moment the ship reaches its
 * landing tile, before any warp/card collapse. Effects that should "land
 * with the ship" delay by this much.
 */
export function walkEndMs(pathLength: number, warp: boolean, cardJump: boolean): number {
	const total = moveDurationMs(pathLength, warp, cardJump);
	const walkIntervals = pathLength * 2;
	const totalIntervals = walkIntervals + (warp ? 4 : 0) + (cardJump ? 4 : 0);
	if (totalIntervals <= 0) return total;
	return Math.round((total * walkIntervals) / totalIntervals);
}
