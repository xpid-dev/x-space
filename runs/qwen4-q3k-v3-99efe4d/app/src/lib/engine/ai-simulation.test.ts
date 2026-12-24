import { describe, expect, it } from "vitest";
import {
	logStats,
	MAX_STEPS,
	negotiationStats,
	playMatch,
	runBatch,
	type Seat,
	summarize,
} from "./sim-harness";

/**
 * Milestone 6 balance simulation — headless AI Pilot matches. The match engine
 * lives in the shared `sim-harness` (also used by the M8 stress suite); this
 * file pins the *balance* expectations: Human-vs-AI mixed crews and All-AI
 * spectator matches must finish by elimination with zero crashes, deadlocks,
 * or hidden round caps.
 *
 * Milestone 7 adds the negotiation layer to the same path: passing on an
 * unowned world opens an Orbital Auction every bidder settles, and human seats
 * script trade proposals AI seats answer. Human seats use the standard baseline
 * bot (buy/build when affordable, liquidate greedily).
 */

const SEEDS = Array.from({ length: 20 }, (_, i) => 9000 + i * 7907);

describe("AI balance simulation — Human vs AI (mixed crews)", () => {
	it("2-player Human-vs-Conservative matches finish by elimination", () => {
		const results = runBatch(["human", "conservative"], SEEDS);
		for (const result of results) {
			expect(result.victoryBy, `seed ${result.seed}`).toBe("elimination");
			expect(result.winnerId).not.toBeNull();
			expect(result.solvent).toBe(1);
			expect(result.steps).toBeLessThanOrEqual(MAX_STEPS);
		}
		logStats(`Human-vs-Conservative: ${JSON.stringify(summarize(results))}`);
	}, 20000);

	it("2-player Human-vs-Aggressive matches finish by elimination", () => {
		const results = runBatch(["human", "aggressive"], SEEDS);
		for (const result of results) {
			expect(result.victoryBy, `seed ${result.seed}`).toBe("elimination");
			expect(result.winnerId).not.toBeNull();
			expect(result.solvent).toBe(1);
			expect(result.steps).toBeLessThanOrEqual(MAX_STEPS);
		}
		logStats(`Human-vs-Aggressive: ${JSON.stringify(summarize(results))}`);
	}, 20000);

	it("4-player mixed crew (2 human, 2 AI) finishes by elimination", () => {
		const seats: Seat[] = ["human", "human", "conservative", "aggressive"];
		const results = runBatch(seats, SEEDS.slice(0, 10));
		for (const result of results) {
			expect(result.victoryBy, `seed ${result.seed}`).toBe("elimination");
			expect(result.winnerId).not.toBeNull();
			expect(result.solvent).toBe(1);
			expect(result.steps).toBeLessThanOrEqual(MAX_STEPS);
		}
		logStats(`Mixed 4P: ${JSON.stringify(summarize(results))}`);
	}, 20000);

	it("Milestone 7: auctions and trades actually run inside matches", () => {
		const results = runBatch(["human", "conservative"], SEEDS.slice(0, 5));
		for (const result of results) {
			expect(result.victoryBy, `seed ${result.seed}`).toBe("elimination");
		}
		// Telemetry proof the negotiation paths are live, not dead code: passes
		// open auctions that settle, and human seats script trade offers the AI
		// answers — both must occur across the batch.
		const auctions = negotiationStats.auctionsWon + negotiationStats.auctionsUnowned;
		expect(auctions, "no auctions settled").toBeGreaterThan(0);
		const trades = negotiationStats.tradesSealed + negotiationStats.tradesDeclined;
		expect(trades, "no trade proposals resolved").toBeGreaterThan(0);
		logStats(`Negotiations (5 seeds): ${JSON.stringify(negotiationStats)}`);
	}, 20000);
});

describe("AI balance simulation — All-AI spectator matches", () => {
	it("2-player Conservative-vs-Aggressive matches finish by elimination", () => {
		const results = runBatch(["conservative", "aggressive"], SEEDS);
		for (const result of results) {
			expect(result.victoryBy, `seed ${result.seed}`).toBe("elimination");
			expect(result.winnerId).not.toBeNull();
			expect(result.solvent).toBe(1);
			expect(result.steps).toBeLessThanOrEqual(MAX_STEPS);
		}
		logStats(`All-AI 2P: ${JSON.stringify(summarize(results))}`);
	}, 20000);

	it("4-player all-AI matches finish by elimination", () => {
		const seats: Seat[] = ["aggressive", "aggressive", "aggressive", "aggressive"];
		const results = runBatch(seats, SEEDS.slice(0, 15));
		for (const result of results) {
			expect(result.victoryBy, `seed ${result.seed}`).toBe("elimination");
			expect(result.winnerId).not.toBeNull();
			expect(result.solvent).toBe(1);
			expect(result.steps).toBeLessThanOrEqual(MAX_STEPS);
		}
		logStats(`All-AI 4P: ${JSON.stringify(summarize(results))}`);
	}, 20000);

	it("every AI match is deterministic under its seed", () => {
		const seats: Seat[] = ["conservative", "aggressive"];
		const first = playMatch(seats, 424242);
		const second = playMatch(seats, 424242);
		expect(second.digest).toBe(first.digest);
		expect(second.steps).toBe(first.steps);
		expect(second.winnerId).toBe(first.winnerId);
		expect(second.rounds).toBe(first.rounds);
	});
});
