export function randomUnit(): number {
	const values = new Uint32Array(1);
	globalThis.crypto.getRandomValues(values);
	return (values[0] ?? 0) / 4_294_967_296;
}

export function sampleUnit(rng: () => number): number {
	const sample = rng();
	if (!Number.isFinite(sample) || sample < 0 || sample >= 1) {
		throw new Error("Randomness source must return a value in [0, 1)");
	}
	return sample;
}

/** Fisher–Yates shuffle; every draw uses the injected source exactly once per swap. */
export function shuffle<T>(items: readonly T[], rng: () => number): T[] {
	const result = [...items];
	for (let index = result.length - 1; index > 0; index -= 1) {
		const swap = Math.floor(sampleUnit(rng) * (index + 1));
		const current = result[index];
		const candidate = result[swap];
		if (current === undefined || candidate === undefined) continue;
		result[index] = candidate;
		result[swap] = current;
	}
	return result;
}
