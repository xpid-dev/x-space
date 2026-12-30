/**
 * Space Monopoly — deterministic seeded RNG (mulberry32).
 * The engine's determinism contract: every roll consumes an injected `Rng`,
 * so Vitest seeds and the E2E `?seed=` seam reproduce identical dice forever.
 *
 * `createRng` additionally exposes the internal 32-bit state so the view layer
 * can snapshot/restore both RNG streams across page reloads (M4 persistence)
 * without disturbing the sequence. `mulberry32` is a thin wrapper over it, so
 * the pinned M1–M3 dice streams can never drift.
 */
import type { Rng } from "./types";

/** A seeded RNG plus its snapshot seam (M4 save/resume). */
export interface SeededRng {
	/** The injectable `Rng` closure (byte-identical to legacy mulberry32). */
	readonly rng: Rng;
	/** Current internal 32-bit state — save this alongside the GameState. */
	getState(): number;
	/** Restore a previously captured state (resumes the exact sequence). */
	setState(state: number): void;
}

/** Small, fast, well-distributed 32-bit PRNG. Same seed → same sequence, everywhere. */
export function mulberry32(seed: number): Rng {
	return createRng(seed).rng;
}

/** Build a seeded RNG whose state can be snapshotted and restored (M4 persistence). */
export function createRng(seed: number): SeededRng {
	let a = seed >>> 0;
	const rng: Rng = () => {
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
	return {
		rng,
		getState: () => a,
		setState: (state: number) => {
			a = state | 0;
		},
	};
}
