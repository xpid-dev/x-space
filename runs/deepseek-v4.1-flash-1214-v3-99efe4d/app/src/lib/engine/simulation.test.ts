import { describe, expect, it } from "vitest";
import { createGame } from "./game";
import { SIMULATION_TRANSITION_LIMIT, simulateMatch } from "./simulation";

const SEEDS = Array.from({ length: 55 }, (_, index) => index + 1);
const COUNTS = [2, 4] as const;

describe("deterministic balance simulation", () => {
	it("defaults all optional modifiers to OFF for standard matches", () => {
		for (const count of COUNTS) {
			expect(createGame(count).modifiers).toEqual({
				quickStart: false,
				turnLimit: false,
				hostileTakeover: false,
			});
		}
	});

	for (const count of COUNTS) {
		it(`finishes all 55 seeded ${count}p standard matches by elimination`, () => {
			const results = SEEDS.map((seed) => simulateMatch(seed, count));
			expect(results).toHaveLength(55);
			for (const result of results) {
				expect(result.playerCount).toBe(count);
				expect(result.winnerId, `seed ${result.seed} winner`).not.toBeNull();
				expect(result.victoryReason, `seed ${result.seed} reason`).toBe("elimination");
				expect(result.rounds, `seed ${result.seed} rounds`).toBeGreaterThanOrEqual(1);
				expect(result.rounds, `seed ${result.seed} rounds`).toBeLessThan(150);
				expect(result.turns, `seed ${result.seed} turns`).toBeGreaterThanOrEqual(1);
				expect(result.turns, `seed ${result.seed} turns`).toBeLessThan(500);
				expect(result.transitions, `seed ${result.seed} transitions`).toBeLessThan(
					SIMULATION_TRANSITION_LIMIT,
				);
				expect(result.finalCredits).toHaveLength(count);
				expect(
					result.finalCredits.every((credits) => Number.isFinite(credits) && credits >= 0),
				).toBe(true);
			}
			const medianRounds = [...results].sort((a, b) => a.rounds - b.rounds)[27]?.rounds ?? 0;
			expect(medianRounds).toBeGreaterThanOrEqual(8);
		});
	}

	it("exercises Orbital Auctions and Direct Asset Trading without stalling", () => {
		const results = SEEDS.flatMap((seed) => COUNTS.map((count) => simulateMatch(seed, count)));
		expect(results.reduce((sum, result) => sum + result.auctions, 0)).toBeGreaterThan(0);
		expect(results.reduce((sum, result) => sum + result.trades, 0)).toBeGreaterThan(0);
		for (const result of results) {
			expect(result.transitions).toBeLessThan(SIMULATION_TRANSITION_LIMIT);
			expect(result.finalCredits.every((credits) => credits >= 0)).toBe(true);
		}
	});

	it("replays identical outcomes for the same seed and player count", () => {
		for (const [seed, count] of [
			[7, 2],
			[23, 4],
			[55, 4],
		] as const) {
			expect(simulateMatch(seed, count)).toEqual(simulateMatch(seed, count));
		}
	});
});
