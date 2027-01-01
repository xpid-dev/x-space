import type { DiceRoll } from "./engine/types";

/**
 * Choreography timing budget (DESIGN-BRIEF §5), reconciled to the ≤3.2s
 * worst-case ceiling: dice settle hold and the warp/capture beat overlap
 * the adjacent hop instead of stacking additively. Worst case:
 * 650 (tumble) + 12×160 (flight, first hop covers the 180ms settle hold)
 * + 590 (warp remainder after the final hop) = 3.16s. Non-warp: 2.77s.
 */
export const TIMING = {
	dice: 650,
	settle: 180,
	step: 160,
	arrival: 200,
	warp: 750,
	capture: 800,
	// Earth Flyby runs concurrently with the pass over space 0.
	earth: 650,
} as const;

/** View-layer set-piece currently playing on board tiles (null = none). */
export type BoardFx =
	| { kind: "warp"; from: number; to: number }
	| { kind: "capture"; space: number }
	| { kind: "earth"; space: number }
	| null;

export function warpRemainder(): number {
	return Math.max(0, TIMING.warp - TIMING.step);
}

export function captureRemainder(): number {
	return Math.max(0, TIMING.capture - TIMING.step);
}

/** Earth Flyby duration in ms (concurrent with the hop over space 0). */
export function earthDuration(): number {
	return TIMING.earth;
}

/** Parse `?dice=3,4;2,2` into a roll queue. Malformed entries are skipped. */
export function parseDiceQueue(search: string): DiceRoll[] {
	const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
	const raw = params.get("dice");
	if (!raw) return [];
	const queue: DiceRoll[] = [];
	for (const entry of raw.split(";")) {
		const [a, b] = entry.split(",");
		const d1 = Number(a);
		const d2 = Number(b);
		if (
			a?.trim() !== "" &&
			b?.trim() !== "" &&
			d1 % 1 === 0 &&
			d2 % 1 === 0 &&
			d1 >= 1 &&
			d1 <= 6 &&
			d2 >= 1 &&
			d2 <= 6
		) {
			queue.push({ d1, d2 });
		}
	}
	return queue;
}

/** Deterministic LCG fallback roller, seeded via `?seed=` (default 42). */
export function makeSeededRoller(seed = 42): () => DiceRoll {
	let state = seed >>> 0 || 1;
	const next = (): number => {
		state = (state * 1664525 + 1013904223) >>> 0;
		return state / 2 ** 32;
	};
	return () => ({ d1: 1 + Math.floor(next() * 6), d2: 1 + Math.floor(next() * 6) });
}

export function seedFromSearch(search: string): number {
	const value = Number(new URLSearchParams(search).get("seed"));
	return Number.isFinite(value) && value !== 0 ? Math.floor(value) : 42;
}
