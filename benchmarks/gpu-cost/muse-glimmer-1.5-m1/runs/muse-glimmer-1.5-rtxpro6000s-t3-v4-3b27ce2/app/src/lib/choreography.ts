/**
 * View-layer pacing budgets (DESIGN-BRIEF §5). Worst case is computed, not
 * asserted in prose: dice tumble + settle + 12 steps at the FX-scaled step
 * duration + the longer of warp/capture FX and the arrival beat (FX and
 * arrival run concurrently, never sequentially) = worstCaseTurnMs() <= 3200.
 * A 12-step FX turn is the binding case: 650 + 180 + 12*162 + 420 = 3194ms.
 */
export const MAX_TURN_MS = 3200;
export const DICE_TUMBLE_MS = 650;
export const DICE_SETTLE_MS = 180;
export const STEP_MS = 175;
export const ARRIVAL_MS = 200;
export const WARP_FX_MS = 420;
export const CAPTURE_FX_MS = 420;

/**
 * Per-step duration for a flight of `stepCount` tiles. Normally STEP_MS, but
 * long FX turns (warp / black-hole capture, whose FX overlays the arrival
 * beat) shrink the step so the whole turn still fits MAX_TURN_MS, staying
 * inside the 160–220ms/step readable band.
 */
export function stepDurationMs(stepCount: number, hasSpecialFx = false): number {
	if (stepCount <= 0) return STEP_MS;
	const tail = hasSpecialFx ? Math.max(WARP_FX_MS, CAPTURE_FX_MS, ARRIVAL_MS) : ARRIVAL_MS;
	const budget = MAX_TURN_MS - DICE_TUMBLE_MS - DICE_SETTLE_MS - tail;
	return Math.min(STEP_MS, Math.max(160, Math.floor(budget / stepCount)));
}

/** Exact worst case: 12 steps into a warp/capture, FX overlapping arrival. */
export function worstCaseTurnMs(): number {
	return (
		DICE_TUMBLE_MS +
		DICE_SETTLE_MS +
		12 * stepDurationMs(12, true) +
		Math.max(WARP_FX_MS, CAPTURE_FX_MS, ARRIVAL_MS)
	);
}

/** Settled cube orientation that brings each face to the front. */
export const DIE_ROTATION: Record<number, string> = {
	1: "rotateX(0deg) rotateY(0deg)",
	2: "rotateX(0deg) rotateY(-90deg)",
	3: "rotateX(-90deg) rotateY(0deg)",
	4: "rotateX(90deg) rotateY(0deg)",
	5: "rotateX(0deg) rotateY(90deg)",
	6: "rotateX(0deg) rotateY(180deg)",
};

/**
 * Inline transform for a die. While rolling, the tumble animation owns the
 * transform (empty inline value). Once settled — including under
 * prefers-reduced-motion, where the tumble collapses to an instant settle —
 * the die must land on DIE_ROTATION[value], never fall back to face 1.
 */
export function dieTransform(rolling: boolean, value: number): string {
	if (rolling) return "";
	return DIE_ROTATION[value] ?? DIE_ROTATION[1] ?? "";
}

/**
 * Parse `?dice=6,6,1,1,...` into a queue of validated pairs.
 * Invalid values are dropped; an odd trailing value is dropped. Exhaustion falls back to random.
 */
export function parseDiceQueue(search: string): [number, number][] {
	const raw = new URLSearchParams(search).get("dice");
	if (!raw) return [];
	const values = raw
		.split(",")
		.map((part) => Number(part.trim()))
		.filter((v) => Number.isInteger(v) && v >= 1 && v <= 6);
	const pairs: [number, number][] = [];
	for (let i = 0; i + 1 < values.length; i += 2) {
		const a = values[i];
		const b = values[i + 1];
		if (a !== undefined && b !== undefined) pairs.push([a, b]);
	}
	return pairs;
}

export function isReducedMotion(search: string): boolean {
	if (new URLSearchParams(search).get("reduced-motion") === "1") return true;
	return (
		typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
	);
}
