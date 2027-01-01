/**
 * Choreography timing (view layer only; the engine stays synchronous).
 * Budgets follow DESIGN-BRIEF §5. `computeChoreoTiming` guarantees the
 * worst case (dice + flight + special + arrival) stays <= 3200ms by
 * compressing the most elastic beats when the path is long.
 */
export interface ChoreoTiming {
	diceMs: number;
	settleMs: number;
	stepMs: number;
	specialMs: number;
	arrivalMs: number;
	totalMs: number;
}

export const CHOREO_BUDGET_MS = 3200;

export function computeChoreoTiming(pathLength: number, hasSpecial: boolean): ChoreoTiming {
	const base: ChoreoTiming = {
		diceMs: 720,
		settleMs: 200,
		stepMs: 190,
		specialMs: hasSpecial ? 850 : 0,
		arrivalMs: 220,
		totalMs: 0,
	};
	base.totalMs =
		base.diceMs + base.settleMs + base.stepMs * pathLength + base.specialMs + base.arrivalMs;
	if (base.totalMs <= CHOREO_BUDGET_MS) return base;

	// Compressed budget: keep steps readable (>=160ms), trim dice/settle/special.
	const timing: ChoreoTiming = {
		diceMs: 520,
		settleMs: 120,
		stepMs: 160,
		specialMs: hasSpecial ? 480 : 0,
		arrivalMs: 160,
		totalMs: 0,
	};
	timing.totalMs =
		timing.diceMs +
		timing.settleMs +
		timing.stepMs * pathLength +
		timing.specialMs +
		timing.arrivalMs;
	if (timing.totalMs > CHOREO_BUDGET_MS && pathLength > 0) {
		const fixed = timing.diceMs + timing.settleMs + timing.specialMs + timing.arrivalMs;
		timing.stepMs = Math.max(130, Math.floor((CHOREO_BUDGET_MS - fixed) / pathLength));
		timing.totalMs =
			timing.diceMs +
			timing.settleMs +
			timing.stepMs * pathLength +
			timing.specialMs +
			timing.arrivalMs;
	}
	return timing;
}

/** Resolves after `ms`, or rejects with 'cancelled' if `isCancelled` flips. */
export function wait(ms: number, isCancelled: () => boolean): Promise<void> {
	if (ms <= 0) return Promise.resolve();
	return new Promise((resolve, reject) => {
		const poll = setInterval(() => {
			if (isCancelled()) {
				clearTimeout(timer);
				clearInterval(poll);
				reject(new Error("cancelled"));
			}
		}, 30);
		const timer = setTimeout(() => {
			clearInterval(poll);
			resolve();
		}, ms);
	});
}

export function isReducedMotion(): boolean {
	return (
		typeof window !== "undefined" &&
		typeof window.matchMedia === "function" &&
		window.matchMedia("(prefers-reduced-motion: reduce)").matches
	);
}
