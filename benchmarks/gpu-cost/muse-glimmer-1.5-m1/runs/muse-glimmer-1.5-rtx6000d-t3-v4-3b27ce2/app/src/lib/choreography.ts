// Pure choreography timing plan (DESIGN-BRIEF §5, M1 §7). The view layer
// schedules display updates from this plan; the engine stays synchronous.
// Invariants: hopMs is always within 160–220ms/tile (never scaled down for
// long rolls), dice tumble 650–850ms, warp/capture 750–950ms, arrival
// 180–250ms, and the worst case (12 hops + effect) stays ≤ 3.2s. The
// effect/arrival beat starts on the *last* hop's landing — not one hop
// later — which is what makes hopMs=160 fit the ceiling (650 + 11·160 +
// 750 = 3160ms).
export interface ChoreographyPlan {
	diceMs: number;
	settleMs: number;
	hopMs: number;
	effectMs: number;
	hopTimes: number[];
	finalMs: number;
	totalMs: number;
}

export function planChoreography(pathLength: number, hasEffect: boolean): ChoreographyPlan {
	const diceMs = hasEffect ? 650 : 750;
	const settleMs = hasEffect ? 0 : 200;
	const hopMs = 160;
	const effectMs = hasEffect ? 750 : 200;
	const hopTimes: number[] = [];
	for (let i = 0; i < pathLength; i++) hopTimes.push(diceMs + settleMs + i * hopMs);
	const lastHop = hopTimes.length > 0 ? (hopTimes.at(-1) as number) : diceMs + settleMs;
	const finalMs = lastHop + effectMs;
	return { diceMs, settleMs, hopMs, effectMs, hopTimes, finalMs, totalMs: finalMs };
}
