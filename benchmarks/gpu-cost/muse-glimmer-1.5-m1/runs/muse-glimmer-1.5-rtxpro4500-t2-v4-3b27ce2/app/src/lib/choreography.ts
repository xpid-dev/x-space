/** Pure view-layer choreography helpers (no DOM). Budgets: docs/DESIGN-BRIEF.md §5. */
export const DICE_TUMBLE_MS = 720;
export const DICE_SETTLE_MS = 200;
export const ARRIVAL_MS = 210;
export const WARP_MS = 850;
export const TURN_BUDGET_MS = 3200;

/** Canonical cube net: 1 front, 6 back, 2 right, 5 left, 3 top, 4 bottom (opposites sum to 7). */
export function faceOrientation(value: number): string {
	switch (value) {
		case 1:
			return "";
		case 6:
			return "rotateY(180deg)";
		case 2:
			return "rotateY(-90deg)";
		case 5:
			return "rotateY(90deg)";
		case 3:
			return "rotateX(-90deg)";
		case 4:
			return "rotateX(90deg)";
		default:
			throw new RangeError(`die face must be 1-6 (got ${value})`);
	}
}

export function prefersReducedMotion(): boolean {
	return (
		typeof window !== "undefined" &&
		typeof window.matchMedia === "function" &&
		window.matchMedia("(prefers-reduced-motion: reduce)").matches
	);
}

/**
 * Per-tile delay fitting the 3.2s worst case. Dice+settle+arrival+warp reserve
 * is subtracted; the 160ms floor is waived only when needed (12-step rolls and
 * warp rolls), clamping at 90ms so long flights stay readable but bounded.
 */
export function stepDelayFor(steps: number, hasWarp = false): number {
	if (steps <= 0) return 0;
	const reserve = DICE_TUMBLE_MS + DICE_SETTLE_MS + ARRIVAL_MS + (hasWarp ? WARP_MS : 0);
	const fitted = Math.floor((TURN_BUDGET_MS - reserve) / steps);
	return Math.min(190, Math.max(90, fitted));
}

export function totalTurnMs(steps: number, hasWarp = false): number {
	return (
		DICE_TUMBLE_MS +
		DICE_SETTLE_MS +
		steps * stepDelayFor(steps, hasWarp) +
		(hasWarp ? WARP_MS : 0) +
		ARRIVAL_MS
	);
}
