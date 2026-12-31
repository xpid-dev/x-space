import type { Rng } from "./types";

/**
 * Deterministic seeded RNG (mulberry32) for tests and the E2E `?seed=` seam.
 * Pure and JSON-friendly — no global state touched.
 */
export function mulberry32(seed: number): Rng {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** Parse a positive integer seed from a URL search param (null when absent/invalid). */
export function parseSeedParam(value: string | null): number | null {
	if (value === null || value.trim() === "") return null;
	const seed = Number(value);
	if (!Number.isInteger(seed) || seed < 0) return null;
	return seed;
}
