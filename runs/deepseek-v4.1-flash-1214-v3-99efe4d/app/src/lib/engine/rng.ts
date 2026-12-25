/** Deterministic 32-bit LCG used by tests and headless simulations. */
export function createSeededRng(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (state * 1664525 + 1013904223) >>> 0;
		return state / 4294967296;
	};
}

export function shuffleWithRng<T>(items: readonly T[], rng: () => number = Math.random): T[] {
	const result = [...items];
	for (let index = result.length - 1; index > 0; index -= 1) {
		const swapIndex = Math.min(index, Math.floor(rng() * (index + 1)));
		const current = result[index];
		const swap = result[swapIndex];
		if (current !== undefined && swap !== undefined) {
			result[index] = swap;
			result[swapIndex] = current;
		}
	}
	return result;
}
