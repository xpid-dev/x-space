/**
 * Deterministic `?dice=3,4;2,6` test seam. Entries are consumed in order,
 * one pair per roll (trapped rolls included). Malformed entries are skipped;
 * once the queue is exhausted, rolls fall back to Math.random.
 */
export interface DiceQueue {
	pairs: readonly [number, number][];
	nextIndex: number;
}

export function parseDiceQueue(raw: string | null | undefined): [number, number][] {
	if (!raw) return [];
	const pairs: [number, number][] = [];
	for (const entry of raw.split(";")) {
		const parts = entry.split(",").map((p) => Number(p.trim()));
		if (parts.length === 2 && parts.every((v) => Number.isInteger(v) && v >= 1 && v <= 6)) {
			pairs.push([parts[0] as number, parts[1] as number]);
		}
	}
	return pairs;
}

/** RNG for one roll: yields the next queued pair, or Math.random if exhausted. */
export function rngFromQueue(queue: DiceQueue): () => number {
	const pair = queue.pairs[queue.nextIndex];
	if (!pair) return Math.random;
	queue.nextIndex += 1;
	let die = 0;
	return () => {
		const face = pair[die] as number;
		die += 1;
		return (face - 1 + 0.5) / 6;
	};
}
