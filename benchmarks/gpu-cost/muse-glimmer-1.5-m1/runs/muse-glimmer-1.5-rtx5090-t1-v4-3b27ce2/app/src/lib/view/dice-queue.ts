/**
 * Deterministic dice seam for E2E: `?dice=3,4,1,2,…` feeds an RNG queue to
 * the engine (floats in [0,1) mapping to the given faces). Malformed input
 * (non-integer, out of 1–6) is ignored entirely; an exhausted queue falls
 * back to Math.random. The engine itself never reads the URL.
 */
export function parseDiceParam(raw: string | null): number[] {
	if (!raw) return [];
	const parts = raw.split(",");
	const faces: number[] = [];
	for (const part of parts) {
		const trimmed = part.trim();
		if (!/^[1-6]$/.test(trimmed)) return [];
		faces.push(Number(trimmed));
	}
	return faces;
}

/** Returns an rng consuming `faces` in order, then Math.random when drained. */
export function diceQueueRng(faces: readonly number[]): () => number {
	let i = 0;
	return () => {
		if (i < faces.length) {
			const face = faces[i++];
			if (face) return (face - 1 + 0.5) / 6;
		}
		return Math.random();
	};
}
