/**
 * Deterministic random number helpers.
 *
 * The engine takes an `Rng` function instead of calling `Math.random()` (or
 * `crypto.getRandomValues`) internally: that keeps unit tests instant and
 * repeatable, keeps a 50-game balance simulation reproducible, and keeps the
 * browser build free of any WebCrypto dependency.
 */

import type { Rng } from "./types";

/** 32-bit mulberry32: tiny, fast, and fully repeatable for a given seed. */
export function mulberry32(seed: number): Rng {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let mixed = state;
		mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
		mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
		return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
	};
}

/**
 * A scripted generator for tests: `fixedRng([0.5, 0.5])` always shows two of a
 * kind, and a scripted array of faces (one value per die, each a float in
 * `[0, 1)`) cycles back to the start so a test never runs dry and the engine
 * never has to reach for `Math.random`.
 */
export function fixedRng(values: readonly number[]): Rng {
	if (values.length === 0) {
		throw new Error("fixedRng needs at least one scripted value.");
	}
	let cursor = 0;
	return () => {
		const value = values[cursor % values.length] as number;
		cursor += 1;
		return value;
	};
}

/**
 * Shorthand for tests and balance runs: `scriptRng([6, 6, 2, 5])` scripts the
 * exact faces the engine will roll (one value per die, cycled), which is the
 * input format Playwright scenarios write — `fixedRng` keeps the maths.
 */
export function scriptRng(pips: readonly number[]): Rng {
	return fixedRng(pips.map((pips_) => (pips_ - 0.5) / 6));
}
