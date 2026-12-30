/**
 * E2E/test seams for the match RNG streams (docs/ENGINEERING.md §3).
 *
 * `?seed=<int>` pins the dice sequence for the whole match; `?credits=<int>`
 * overrides commander 0's starting reserve. Deck shuffles + Quick Start draws
 * consume a *derived* stream (seed XOR constant) and the AI decision stream
 * derives from yet another constant — never touching the dice/deck constants, so
 * the pinned E2E seeds (20/23) stay byte-identical across milestones.
 */
import { createRng, type SeededRng } from "$lib/engine/rng";

/** Deck-stream derivation constant (M3 — frozen). */
const DECK_STREAM_XOR = 0x9e3779b9;
/** AI decision-stream derivation constant (M6 — frozen, distinct from dice/deck). */
const AI_STREAM_XOR = 0x51ed270b;

/** Test seam: `?seed=<int>` pins the dice sequence for the whole match. */
export function readSeed(): number | null {
	if (typeof window === "undefined") {
		return null;
	}
	const raw = new URLSearchParams(window.location.search).get("seed");
	if (raw === null || raw.trim() === "") {
		return null;
	}
	const parsed = Number.parseInt(raw, 10);
	return Number.isFinite(parsed) ? parsed : null;
}

/** Test seam: `?credits=<int>` overrides commander 0's starting reserve. */
export function readCreditsSeam(): number | null {
	if (typeof window === "undefined") {
		return null;
	}
	const raw = new URLSearchParams(window.location.search).get("credits");
	if (raw === null || raw.trim() === "") {
		return null;
	}
	const parsed = Number.parseInt(raw, 10);
	return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

/** The three derived RNG streams for a match (all null when unseeded/ambient). */
export interface MatchRngStreams {
	readonly dice: SeededRng | null;
	readonly deck: SeededRng | null;
	readonly ai: SeededRng | null;
}

/** Build the dice/deck/AI streams from a (possibly null) seed. */
export function buildMatchStreams(seed: number | null): MatchRngStreams {
	if (seed === null) {
		return { dice: null, deck: null, ai: null };
	}
	return {
		dice: createRng(seed),
		deck: createRng((seed ^ DECK_STREAM_XOR) | 0),
		ai: createRng((seed ^ AI_STREAM_XOR) | 0),
	};
}
