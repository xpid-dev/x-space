/** Default convenience RNG for the UI; deterministic tests inject their own source. */
export function randomDieValue(): number {
	return Math.random();
}
