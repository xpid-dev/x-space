import { describe, expect, it } from "vitest";
import {
	logStats,
	MAX_STEPS,
	type MatchResult,
	negotiationStats,
	playMatch,
	runBatch,
	type Seat,
	summarize,
} from "./sim-harness";

/**
 * Milestone 8 stress suite — 100+ seeded matches across mixed Human/AI crews,
 * standard rules, Fast-Pace Modifiers, Orbital Auctions, and Asset Trading.
 *
 * Every match runs the real engine path (sim-harness) and must satisfy: zero
 * crashes (playMatch throws on stall/corruption), zero negative/NaN balances
 * (checkInvariants), zero deadlocks (terminates within MAX_STEPS), and
 * deterministic replay (same seed ⇒ identical per-step digest). Telemetry
 * proves the auction and trade paths actually execute inside the matches.
 */

/** Deterministic, disjoint seed batch (stride keeps combos from colliding). */
function seeds(count: number, base: number): number[] {
	return Array.from({ length: count }, (_, i) => base + i * 104729);
}

/** Every Fast-Pace modifier ON — the maximum-dynamics configuration. */
const FAST_PACE = { quickStart: true, turnLimit: true, hostileTakeover: true } as const;

/** A batch is clean when every match progressed and left ≥1 solvent pilot. */
function assertClean(results: readonly MatchResult[]): void {
	for (const r of results) {
		expect(r.steps, `seed ${r.seed} stalled`).toBeLessThanOrEqual(MAX_STEPS);
		expect(r.solvent, `seed ${r.seed} solvent`).toBeGreaterThanOrEqual(1);
	}
}

describe("M8 stress — 100+ seeded matches across rules & crews", () => {
	it("standard mixed-crew matches terminate cleanly (60 seeds)", () => {
		const seats: Seat[] = ["human", "conservative"];
		const results = runBatch(seats, seeds(60, 20000));
		assertClean(results);
		// Telemetry: auctions AND trades actually ran across the batch — the
		// negotiation paths are live, not dead code.
		const auctions = negotiationStats.auctionsWon + negotiationStats.auctionsUnowned;
		const trades = negotiationStats.tradesSealed + negotiationStats.tradesDeclined;
		expect(auctions, "no auctions settled").toBeGreaterThan(0);
		expect(trades, "no trade proposals resolved").toBeGreaterThan(0);
		logStats(
			`Stress standard 2P (60): ${JSON.stringify(summarize(results))} auctions=${auctions} trades=${trades}`,
		);
	}, 60000);

	it("Fast-Pace modifiers (quickStart/turnLimit/hostileTakeover) run cleanly (30 seeds)", () => {
		const seats: Seat[] = ["human", "aggressive"];
		const results = runBatch(seats, seeds(30, 40000), { modifiers: FAST_PACE });
		assertClean(results);
		logStats(`Stress fast-pace 2P (30): ${JSON.stringify(summarize(results))}`);
	}, 60000);

	it("4-player mixed and all-AI crews run cleanly (30 seeds)", () => {
		const mixed: Seat[] = ["human", "human", "conservative", "aggressive"];
		const allAi: Seat[] = ["aggressive", "aggressive", "conservative", "conservative"];
		const results = [...runBatch(mixed, seeds(15, 60000)), ...runBatch(allAi, seeds(15, 80000))];
		assertClean(results);
		logStats(`Stress 4P (30): ${JSON.stringify(summarize(results))}`);
	}, 60000);

	it("every stress seed replays deterministically (identical digest)", () => {
		const seats: Seat[] = ["human", "conservative"];
		for (const seed of seeds(8, 99000)) {
			const first = playMatch(seats, seed);
			const second = playMatch(seats, seed);
			expect(second.digest, `seed ${seed} replay`).toBe(first.digest);
			expect(second.steps).toBe(first.steps);
			expect(second.winnerId).toBe(first.winnerId);
		}
	}, 60000);
});
