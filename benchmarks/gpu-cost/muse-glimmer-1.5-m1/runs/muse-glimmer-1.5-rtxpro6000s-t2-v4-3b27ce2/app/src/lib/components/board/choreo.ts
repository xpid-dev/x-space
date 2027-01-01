// Choreography pacing (view layer only). Budget: dice tumble 650ms (runs
// concurrently, started before hops), hops start at 320ms (dice still
// settling), 160ms per tile, warp 750ms, Black Hole capture 700ms, arrival
// 180ms. The warp beat replaces the warp step's hop in the director, so the
// worst case is 320 + 12*160 + 750 + 180 = 3170ms <= 3.2s (see
// worstCaseRollMs). Black-hole capture worst case is lower (no warp beat).
export const DICE_MS = 650;
export const HOP_START_MS = 320;
export const HOP_MS = 160;
export const WARP_MS = 750;
export const CAPTURE_MS = 700;
export const ARRIVAL_MS = 180;

/** Wall-clock worst case for one roll: 12 dice steps plus a warp or capture. */
export function worstCaseRollMs(): number {
	return Math.max(
		HOP_START_MS + 12 * HOP_MS + WARP_MS + ARRIVAL_MS,
		HOP_START_MS + 12 * HOP_MS + CAPTURE_MS,
	);
}

export function reducedMotion(): boolean {
	return (
		typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
	);
}

export function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Parse `?dice=3,4;2,2` into an ordered queue. Malformed segments are skipped. */
export function parseDiceParam(search: string): readonly [number, number][] {
	const raw = new URLSearchParams(search).get("dice");
	if (!raw) return [];
	const queue: [number, number][] = [];
	for (const segment of raw.split(";")) {
		const parts = segment.split(",");
		if (parts.length !== 2) continue;
		const a = Number(parts[0]);
		const b = Number(parts[1]);
		if (Number.isInteger(a) && Number.isInteger(b) && a >= 1 && a <= 6 && b >= 1 && b <= 6) {
			queue.push([a, b]);
		}
	}
	return queue;
}
