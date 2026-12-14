/**
 * Deterministic, serializable RNG for the engine.
 *
 * mulberry32 expressed as a pure step function: the PRNG state lives in
 * `GameState.rngState` (a plain number), so games are reproducible from a
 * seed and states stay JSON-serializable for future localStorage persistence.
 * No module-level mutable state, no Math.random inside engine transitions.
 */

/** One mulberry32 step: derives a u32 and the next state. */
export function nextU32(state: number): { value: number; next: number } {
	const next = (state + 0x6d2b79f5) | 0;
	let t = next;
	t = Math.imul(t ^ (t >>> 15), t | 1);
	t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
	const value = (t ^ (t >>> 14)) >>> 0;
	return { value, next };
}

/** Roll one six-sided die, advancing the PRNG state. */
export function rollDie(rngState: number): { die: number; rngState: number } {
	const { value, next } = nextU32(rngState);
	return { die: (value % 6) + 1, rngState: next };
}

/**
 * Fresh seed for production games. Only ever called by `createGame` when the
 * caller does not inject one — tests and E2E always pass explicit seeds.
 */
export function randomSeed(): number {
	return Math.floor(Math.random() * 0xffffffff) >>> 0 || 1;
}
