/** View-layer choreography pacing. The engine settles synchronously; these
 * budgets only pace the animation toward already-settled state. */

export const DICE_TUMBLE_MS = 650;
export const DICE_SETTLE_MS = 180;
export const ARRIVAL_BEAT_MS = 200;
export const SPECIAL_FX_MS = 450; // warp / black-hole capture, replaces the arrival beat
export const TURN_CEILING_MS = 3200;
export const MIN_STEP_MS = 160;
export const MAX_STEP_MS = 200;

/** Per-tile step duration that keeps a full roll within the 3.2s ceiling. */
export function stepDurationMs(stepCount: number, hasSpecialFx: boolean): number {
	if (stepCount <= 0) return 0;
	const budget =
		TURN_CEILING_MS -
		DICE_TUMBLE_MS -
		DICE_SETTLE_MS -
		(hasSpecialFx ? SPECIAL_FX_MS : ARRIVAL_BEAT_MS);
	return Math.min(MAX_STEP_MS, Math.max(MIN_STEP_MS, Math.floor(budget / stepCount)));
}

/**
 * Parse the deterministic E2E seam `?dice=4,4,1,2,...` into face pairs.
 * Invalid entries (non-integers, out of 1..6) are dropped; a trailing
 * unpaired face is ignored. Exhaustion falls back to the caller's RNG.
 */
export function parseDiceQueue(search: string): number[][] {
	const params = new URLSearchParams(search);
	const raw = params.get("dice");
	if (!raw) return [];
	const faces = raw
		.split(",")
		.map((part) => Number(part.trim()))
		.filter((face) => Number.isInteger(face) && face >= 1 && face <= 6);
	const pairs: number[][] = [];
	for (let i = 0; i + 1 < faces.length; i += 2) {
		const first = faces[i];
		const second = faces[i + 1];
		if (first !== undefined && second !== undefined) pairs.push([first, second]);
	}
	return pairs;
}

export function isReducedMotion(): boolean {
	return (
		typeof window !== "undefined" &&
		typeof window.matchMedia === "function" &&
		window.matchMedia("(prefers-reduced-motion: reduce)").matches
	);
}

/** Ring index -> 1-based CSS grid placement on the perimeter of an 8x8 grid. */
export function gridPlacement(index: number): { row: number; col: number } {
	if (index === 0) return { row: 8, col: 8 };
	if (index <= 6) return { row: 8, col: 8 - index };
	if (index === 7) return { row: 8, col: 1 };
	if (index <= 13) return { row: 15 - index, col: 1 };
	if (index === 14) return { row: 1, col: 1 };
	if (index <= 20) return { row: 1, col: index - 13 };
	if (index === 21) return { row: 1, col: 8 };
	return { row: index - 20, col: 8 };
}
