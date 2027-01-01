/**
 * Pure choreography helpers (view layer only). The engine settles state
 * synchronously; these helpers shape the staged animation that plays over
 * it. Timing budgets come from docs/DESIGN-BRIEF.md §5.
 */

/** Dice tumble + settle hold. Worst case: 700 + 180 + 12×180 + 180 < 3.2s. */
export const DICE_TUMBLE_MS = 700;
export const DICE_SETTLE_MS = 180;
export const STEP_MS = 180;
export const ARRIVAL_MS = 180;
export const WARP_MS = 750;
export const CAPTURE_MS = 800;

export const MAX_TURN_MS = 3200;

/**
 * CSS 3D orientation that brings `value` to the front of the cube.
 * Face layout: 1 front, 6 back, 2 right, 5 left, 3 top, 4 bottom
 * (opposites sum to 7).
 */
export function diceOrientation(value: number): { rotateX: number; rotateY: number } {
	switch (value) {
		case 1:
			return { rotateX: 0, rotateY: 0 };
		case 2:
			return { rotateX: 0, rotateY: -90 };
		case 3:
			return { rotateX: -90, rotateY: 0 };
		case 4:
			return { rotateX: 90, rotateY: 0 };
		case 5:
			return { rotateX: 0, rotateY: 90 };
		case 6:
			return { rotateX: 0, rotateY: 180 };
		default:
			throw new RangeError(`Dice value must be 1–6, got ${value}`);
	}
}

/**
 * Split an engine `path` into dice-step tiles and a trailing warp jump.
 * When `warpFrom` is set, the final path entry is the warp destination and
 * is excluded from the stepwise flight.
 */
export function splitFlight(
	path: readonly number[],
	warpFrom: number | null,
): { steps: number[]; warp: { from: number; to: number } | null } {
	if (warpFrom === null || path.length === 0) {
		return { steps: [...path], warp: null };
	}
	const to = path[path.length - 1];
	if (to === undefined) return { steps: [...path], warp: null };
	return { steps: path.slice(0, -1), warp: { from: warpFrom, to } };
}

/** Pips for a face as a 3×3 grid of occupied cells (row-major). */
export function facePips(value: number): boolean[] {
	const layouts: Record<number, boolean[]> = {
		1: [false, false, false, false, true, false, false, false, false],
		2: [true, false, false, false, false, false, false, false, true],
		3: [true, false, false, false, true, false, false, false, true],
		4: [true, false, true, false, false, false, true, false, true],
		5: [true, false, true, false, true, false, true, false, true],
		6: [true, false, true, true, false, true, true, false, true],
	};
	const layout = layouts[value];
	if (!layout) throw new RangeError(`Dice value must be 1–6, got ${value}`);
	return layout;
}

/**
 * Beat durations for a flight, scaled down proportionally when the raw
 * budget would breach the 3.2s worst-case ceiling (a 12-tile warp is the
 * binding case). Dice and settle beats are never scaled.
 */
export function scaledBeats(
	stepCount: number,
	hasWarp: boolean,
): { stepMs: number; warpMs: number } {
	const raw = stepCount * STEP_MS + (hasWarp ? WARP_MS : ARRIVAL_MS);
	const fixed = DICE_TUMBLE_MS + DICE_SETTLE_MS;
	const scale = raw > 0 ? Math.min(1, (MAX_TURN_MS - fixed) / raw) : 1;
	return {
		stepMs: Math.max(60, Math.floor(STEP_MS * scale)),
		warpMs: Math.max(120, Math.floor((hasWarp ? WARP_MS : ARRIVAL_MS) * scale)),
	};
}

/** Total choreography duration (ms) for a flight after clamping. */
export function flightBudgetMs(stepCount: number, hasWarp: boolean): number {
	const { stepMs, warpMs } = scaledBeats(stepCount, hasWarp);
	return DICE_TUMBLE_MS + DICE_SETTLE_MS + stepCount * stepMs + warpMs;
}
