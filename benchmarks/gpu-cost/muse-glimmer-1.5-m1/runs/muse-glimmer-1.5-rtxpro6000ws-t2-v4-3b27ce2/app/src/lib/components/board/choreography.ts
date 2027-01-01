/**
 * Choreography budgets (DESIGN-BRIEF §5, capped so worst case ≤ 3.2s):
 * dice 650 + settle 170 + 12×165 steps + 320 warp hop (replacing arrival) = 3180ms.
 */
export const TIMING = {
	diceTumble: 650,
	diceSettle: 170,
	step: 165,
	arrival: 180,
	warpHop: 320,
	capture: 300,
} as const;

export function prefersReducedMotion(): boolean {
	return (
		typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
	);
}

/** Parse `?dice=3,4;1,2` into validated die pairs. Invalid entries are dropped. */
export function parseDiceSeed(raw: string | null): [number, number][] {
	if (!raw) return [];
	const pairs: [number, number][] = [];
	for (const chunk of raw.split(";")) {
		const parts = chunk.split(",").map((s) => Number(s.trim()));
		if (parts.length === 2 && parts.every((v) => Number.isInteger(v) && v >= 1 && v <= 6)) {
			pairs.push([parts[0] as number, parts[1] as number]);
		}
	}
	return pairs;
}

/** RNG consuming seeded faces (exactly two calls per roll), falling back to Math.random. */
export function seededRng(pairs: [number, number][]): () => number {
	let index = 0;
	return () => {
		const pair = pairs[Math.floor(index / 2)];
		const face = pair?.[index % 2];
		index += 1;
		if (face === undefined) return Math.random();
		return (face - 0.5) / 6;
	};
}
