/**
 * Deterministic RNG seam for the engine.
 *
 * The engine is pure: it never reads `Math.random()` or the wall clock.
 * A caller passes a `Rng` (or the engine falls back to a crypto-backed one).
 * Tests and E2E replay the engine with a seeded RNG; live play uses the
 * random fallback (no seed).
 */

export type Rng = () => number;

/** Mulberry32 — small, fast, deterministic. Returns values in [0, 1). */
export function mulberry32(seed: number): Rng {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** Create a seeded RNG. Seed is store-only (never part of engine state). */
export function createRng(seed: number): Rng {
	if (!Number.isInteger(seed)) throw new RangeError("seed must be an integer");
	return mulberry32(seed);
}

/**
 * Live-play fallback: a crypto-backed uniform generator. Fresh instances per
 * call are fine because a single roll only draws a handful of values.
 */
export function randomRng(): Rng {
	const cryptoObj = globalThis.crypto;
	if (!cryptoObj?.getRandomValues) {
		throw new Error("crypto.getRandomValues is unavailable — pass an explicit seeded RNG");
	}
	return () => {
		const buf = new Uint32Array(1);
		cryptoObj.getRandomValues(buf);
		return buf[0] / 4294967296;
	};
}

/**
 * Derived sub-RNG streams — the seed seam's sanctioned extension.
 *
 * Card draws and Quick Start dealing must NEVER consume from the dice stream:
 * that would shift every roll of an existing seed (and silently invalidate
 * M1/M2 E2E expectations). Instead, the store and tests derive independent
 * streams from the same seed via subRng(seed, tag).
 *
 * Tags are fixed and documented here — never invent new ones at call sites.
 */
export const SUB_TAG_CARDS = 0xc0a17;
export const SUB_TAG_QUICK_START = 0x9ee1a7;

export function subRng(seed: number, tag: number): Rng {
	if (!Number.isInteger(seed)) throw new RangeError("seed must be an integer");
	return mulberry32((seed ^ Math.imul(tag, 2654435761)) >>> 0);
}

/** A seeded RNG whose internal counter survives save/load round-trips. */
export interface SeededRng {
	/** The uniform generator — drop into any engine call site that takes `Rng`. */
	rng: Rng;
	/** Current internal counter (uint32). Safe to persist. */
	getState(): number;
	/** Restore from a previously persisted counter. */
	restore(state: number): void;
}

/**
 * Persistable seeded RNG — the seed-everywhere seam for Milestone 4.
 *
 * Same algorithm as `createRng` (mulberry32) but exposes the internal `a`
 * counter so a match can be saved mid-flight and resumed byte-identically:
 * restore with the persisted counter and the stream continues exactly where
 * it left off. `restore` coerces with `>>> 0` so a negative counter from a
 * malformed payload can never corrupt the stream.
 */
export function createSeededRng(seed: number): SeededRng {
	if (!Number.isInteger(seed)) throw new RangeError("seed must be an integer");
	let a = seed >>> 0;
	return {
		rng: () => {
			a = (a + 0x6d2b79f5) | 0;
			let t = Math.imul(a ^ (a >>> 15), 1 | a);
			t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
			return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
		},
		getState: () => a >>> 0,
		restore: (state: number) => {
			if (!Number.isInteger(state)) throw new RangeError("rng state must be an integer");
			a = state >>> 0;
		},
	};
}

/**
 * Derived persistable sub-stream seed — same derivation as `subRng`.
 * Used to build the dice/cards/quickStart streams for a match without
 * consuming the dice stream.
 */
export function subStreamSeed(seed: number, tag: number): number {
	if (!Number.isInteger(seed)) throw new RangeError("seed must be an integer");
	return (seed ^ Math.imul(tag, 2654435761)) >>> 0;
}
