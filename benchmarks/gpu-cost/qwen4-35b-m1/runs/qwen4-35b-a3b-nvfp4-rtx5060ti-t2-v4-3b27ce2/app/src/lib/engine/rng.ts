/**
 * Deterministic PRNG utilities. Pure TypeScript — safe for the engine layer.
 * The store injects a seeded `mulberry32` stream (via the `?seed=` query
 * parameter) so E2E specs can replay exact dice sequences; production rolls
 * fall back to Math.random in the view layer, never here.
 */
import type { Rng } from "./types";

/**
 * mulberry32 — small, fast, well-distributed 32-bit PRNG.
 * Returns a generator yielding floats in [0, 1) for a given integer seed.
 */
export function mulberry32(seed: number): Rng {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = state;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}
