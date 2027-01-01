/** View-layer pacing budgets (docs/DESIGN-BRIEF.md §5). The engine stays pure & synchronous. */
export const DICE_TUMBLE_MS = 650;
export const DICE_HOLD_MS = 180;
export const ARRIVAL_MS = 200;
export const WARP_OR_CAPTURE_MS = 650; // compressed from the 750–950ms set-piece so the ≤3.2s ceiling holds
export const MAX_TURN_MS = 3200;

export function stepDurationMs(steps: number, special: boolean): number {
	if (steps <= 0) return 180;
	if (!special) return steps >= 10 ? 160 : 190;
	// Warp/capture rolls: spend the remaining ceiling budget so dice + steps + special ≤ 3.2s.
	const budget = MAX_TURN_MS - DICE_TUMBLE_MS - DICE_HOLD_MS - WARP_OR_CAPTURE_MS;
	return Math.max(140, Math.min(180, Math.floor(budget / steps)));
}

/** Parse `?dice=3,4;5,5` into a validated queue of rolls. Malformed entries are skipped. */
export function parseDiceQueue(search: string): [number, number][] {
	const raw = new URLSearchParams(search).get("dice");
	if (!raw) return [];
	const queue: [number, number][] = [];
	for (const part of raw.split(";")) {
		const bits = part.split(",").map((b) => Number(b.trim()));
		if (bits.length === 2 && bits.every((b) => Number.isInteger(b) && b >= 1 && b <= 6)) {
			queue.push([bits[0] as number, bits[1] as number]);
		}
	}
	return queue;
}
