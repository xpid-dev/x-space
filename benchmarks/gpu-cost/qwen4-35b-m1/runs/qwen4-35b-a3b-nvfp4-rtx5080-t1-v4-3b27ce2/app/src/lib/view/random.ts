/**
 * View-layer RNG. The engine receives an injected `Rng` and never touches
 * `Math.random` itself (ENFORCE: eslint no-restricted-properties in engine/).
 *
 * `?xspace-test` E2E runs may queue deterministic die faces through the typed
 * test hook; the queue is consumed first, then live randomness resumes.
 */

import type { Rng } from "$lib/engine/types";

let queuedFaces: number[] = [];

export const liveRng: Rng = () => Math.random();

export function queueDiceFaces(faces: readonly number[]): void {
	queuedFaces = [...faces];
}

export function clearDiceQueue(): void {
	queuedFaces = [];
}

/** RNG used for real play: queued test faces first, then Math.random. */
export function gameRng(): Rng {
	return () => {
		const face = queuedFaces.shift();
		if (face !== undefined && Number.isInteger(face) && face >= 1 && face <= 6) {
			return (face - 1) / 6;
		}
		return Math.random();
	};
}
