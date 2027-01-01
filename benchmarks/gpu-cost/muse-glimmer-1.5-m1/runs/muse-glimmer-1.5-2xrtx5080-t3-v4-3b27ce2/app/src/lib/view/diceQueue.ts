/**
 * Deterministic dice seam for E2E: `?dice=1,1;2,3` queues faces in order.
 * Invalid groups/faces are dropped. When the queue is exhausted the caller
 * falls back to Math.random (E2E must supply enough groups).
 */
export function parseDiceQueue(search: string): number[] {
	const params = new URLSearchParams(search);
	const raw = params.get("dice");
	if (!raw) return [];
	const faces: number[] = [];
	for (const group of raw.split(";")) {
		const parts = group.split(",").map((p) => Number(p.trim()));
		if (parts.length === 2 && parts.every((n) => Number.isInteger(n) && n >= 1 && n <= 6)) {
			faces.push(parts[0] as number, parts[1] as number);
		}
	}
	return faces;
}

/** An rng that consumes queued faces first, then falls back to Math.random. */
export function makeQueuedRng(queue: number[]): () => number {
	let index = 0;
	return () => {
		const face = queue[index];
		if (face === undefined) return Math.random();
		index += 1;
		return (face - 1) / 6 + 0.5 / 6;
	};
}
