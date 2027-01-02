/**
 * Choreography timing constants (view layer only; the engine stays synchronous).
 *
 * Worst-case budget: dice 650 (its final ~200ms is the settle recoil, so no
 * separate settle hold is added) + 11 steps x 160ms + warp/capture set-piece
 * 750ms starting on the final-hop lift (the arrival beat is subsumed by the
 * set-piece exit) = 3160ms <= 3200ms. Non-set-piece worst case:
 * 650 + 12 x 160 + 200 arrival = 2770ms.
 */
export const DICE_TUMBLE_MS = 650;
export const ARRIVAL_MS = 200;
export const WARP_MS = 750;
export const CAPTURE_MS = 750;
export const EARTH_MS = 700;
export const STEP_MS_FAST = 160;
export const STEP_MS = 200;

export function stepDuration(roll: number): number {
	return roll <= 6 ? STEP_MS : STEP_MS_FAST;
}

/** Parse a deterministic `?dice=3,4,6,6,...` queue. Invalid or unpaired values are dropped. */
export function parseDiceQueue(search: string): number[][] {
	const raw = new URLSearchParams(search).get("dice");
	if (!raw) return [];
	const values = raw
		.split(",")
		.map((part) => Number.parseInt(part.trim(), 10))
		.filter((value) => Number.isInteger(value) && value >= 1 && value <= 6);
	const pairs: number[][] = [];
	for (let i = 0; i + 1 < values.length; i += 2) {
		const a = values[i];
		const b = values[i + 1];
		if (a !== undefined && b !== undefined) pairs.push([a, b]);
	}
	return pairs;
}

export function randomDie(): number {
	return 1 + Math.floor(Math.random() * 6);
}
