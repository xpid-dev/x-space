/** View-layer choreography timing (DESIGN-BRIEF §5). The engine settles
 *  synchronously; these helpers only pace the animation toward it.
 *  All beats share one hard 3.2s ceiling: `turnPacing` computes dice, flight,
 *  special (warp / capture) and arrival together. The per-tile step compresses
 *  from 220ms toward a 110ms floor first; only if even that would breach the
 *  ceiling are the fixed beats scaled down proportionally (they stay inside
 *  their DESIGN-BRIEF ranges for every reachable flight, 1–12 steps). */

export const TURN_BUDGET_MS = 3200;
export const DICE_TUMBLE_MS = 750;
export const DICE_SETTLE_MS = 200;
export const ARRIVAL_MS = 210;
export const WARP_MS = 850;
export const CAPTURE_MS = 800;
/** Lowest per-tile step used when compressing a long flight + special beat. */
export const MIN_STEP_MS = 110;
export const MAX_STEP_MS = 220;

export interface TurnPacing {
	diceTumbleMs: number;
	diceSettleMs: number;
	stepMs: number;
	specialMs: number;
	arrivalMs: number;
	totalMs: number;
}

export function prefersReducedMotion(): boolean {
	return (
		typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
	);
}

/** Pacing for one roll: dice tumble/settle, `stepCount` tile hops, one
 *  optional special beat (`specialMs`), and the arrival beat. Guarantees
 *  `totalMs <= TURN_BUDGET_MS` for every reachable flight (1–12 steps). */
export function turnPacing(stepCount: number, specialMs: number): TurnPacing {
	const special = Math.max(0, Math.floor(specialMs));
	const nominal: Omit<TurnPacing, "stepMs" | "totalMs"> = {
		diceTumbleMs: DICE_TUMBLE_MS,
		diceSettleMs: DICE_SETTLE_MS,
		specialMs: special,
		arrivalMs: ARRIVAL_MS,
	};
	const fixedSum =
		nominal.diceTumbleMs + nominal.diceSettleMs + nominal.specialMs + nominal.arrivalMs;

	if (stepCount <= 0) {
		return { ...nominal, stepMs: 0, totalMs: fixedSum };
	}

	const step = Math.min(MAX_STEP_MS, Math.floor((TURN_BUDGET_MS - fixedSum) / stepCount));
	if (step >= MIN_STEP_MS) {
		return { ...nominal, stepMs: step, totalMs: fixedSum + step * stepCount };
	}

	// Long flight + special beat: hold the step at its floor and compress
	// the fixed beats proportionally so the ceiling still holds.
	const fixedBudget = Math.max(0, TURN_BUDGET_MS - MIN_STEP_MS * stepCount);
	const scale = fixedSum > 0 ? fixedBudget / fixedSum : 0;
	const scaled = (value: number): number => Math.max(1, Math.floor(value * scale));
	const pacing: TurnPacing = {
		diceTumbleMs: scaled(nominal.diceTumbleMs),
		diceSettleMs: scaled(nominal.diceSettleMs),
		stepMs: MIN_STEP_MS,
		specialMs: scaled(nominal.specialMs),
		arrivalMs: scaled(nominal.arrivalMs),
		totalMs: 0,
	};
	pacing.totalMs =
		pacing.diceTumbleMs +
		pacing.diceSettleMs +
		pacing.stepMs * stepCount +
		pacing.specialMs +
		pacing.arrivalMs;
	// Rounding up via the 1ms floor can only matter for absurd step counts;
	// trim the largest fixed beat until the ceiling holds.
	while (pacing.totalMs > TURN_BUDGET_MS) {
		const keys = ["diceTumbleMs", "specialMs", "arrivalMs", "diceSettleMs"] as const;
		const key = keys.find((k) => pacing[k] > 1);
		if (!key) break;
		pacing[key] -= 1;
		pacing.totalMs -= 1;
	}
	return pacing;
}

export function stepDuration(stepCount: number, specialMs: number): number {
	return turnPacing(stepCount, specialMs).stepMs;
}

export function delay(ms: number): Promise<void> {
	return new Promise((resolve) => {
		setTimeout(resolve, ms);
	});
}
