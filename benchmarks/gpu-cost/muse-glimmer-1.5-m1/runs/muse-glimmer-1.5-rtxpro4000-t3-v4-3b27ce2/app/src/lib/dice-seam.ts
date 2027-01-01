/** Deterministic dice seam for E2E: `?dice=d1,d2;d1,d2;...` consumed in order.
 *  Malformed entries are skipped; when the queue is exhausted the caller
 *  falls back to a real rng. Never patches Math.random. */

export type DicePair = readonly [number, number];

export function parseDiceParam(search: string): DicePair[] {
	const params = new URLSearchParams(search);
	const raw = params.get("dice");
	if (!raw) return [];
	const pairs: DicePair[] = [];
	for (const chunk of raw.split(";")) {
		const parts = chunk.split(",").map((p) => Number(p.trim()));
		if (
			parts.length === 2 &&
			parts[0] !== undefined &&
			parts[1] !== undefined &&
			parts.every((v) => Number.isInteger(v) && v >= 1 && v <= 6)
		) {
			pairs.push([parts[0], parts[1]] as DicePair);
		}
	}
	return pairs;
}

export function nextDice(queue: DicePair[]): DicePair | null {
	return queue.shift() ?? null;
}
