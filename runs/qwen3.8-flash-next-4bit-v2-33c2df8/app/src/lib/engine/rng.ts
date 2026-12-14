/**
 * Injectable randomness helpers for the headless engine (docs/ENGINEERING.md §3:
 * tests inject RNGs so nothing flakes). `Math.random` stays the production
 * default; `mulberry32` gives tests and the E2E seam a seedable alternative.
 */

import type { Rng } from "./types";

export type { Rng } from "./types";

/** Deterministic 32-bit PRNG (mulberry32) — same seed ⇒ same stream. */
export function mulberry32(seed: number): Rng {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** Fisher–Yates shuffle returning a NEW array (the input stays untouched). */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
	const out = [...items];
	for (let i = out.length - 1; i > 0; i--) {
		const j = Math.floor(rng() * (i + 1));
		const head = out[i] as T;
		const tail = out[j] as T;
		out[i] = tail;
		out[j] = head;
	}
	return out;
}
