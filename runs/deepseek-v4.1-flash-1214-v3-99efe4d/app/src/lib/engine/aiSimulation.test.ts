import { describe, expect, it } from "vitest";
import { type AiSimulationSeat, simulateAiMatch } from "./aiSimulation";
import { SIMULATION_TRANSITION_LIMIT } from "./simulation";

const ALL_AI_SEEDS = Array.from({ length: 20 }, (_, index) => index + 1);
const MIXED_SEEDS = Array.from({ length: 10 }, (_, index) => index + 1);

function human(name = "Human"): AiSimulationSeat {
	return { controller: "human", aiProfile: null, name };
}

function ai(profile: "conservative" | "aggressive", name?: string): AiSimulationSeat {
	return { controller: "ai", aiProfile: profile, name: name ?? `${profile} pilot` };
}

describe("AI and mixed headless matches", () => {
	it("finishes all-AI 2p matches for every profile pairing by elimination", () => {
		const matchups: readonly [AiSimulationSeat, AiSimulationSeat][] = [
			[ai("conservative"), ai("conservative")],
			[ai("conservative"), ai("aggressive")],
			[ai("aggressive"), ai("aggressive")],
		];
		for (const seats of matchups) {
			const results = ALL_AI_SEEDS.map((seed) => simulateAiMatch(seed, seats));
			for (const result of results) {
				expect(result.playerCount).toBe(2);
				expect(result.aiSeats).toBe(2);
				expect(result.humanSeats).toBe(0);
				expect(result.seats).toEqual([
					{ controller: "ai", aiProfile: seats[0]?.aiProfile ?? null },
					{ controller: "ai", aiProfile: seats[1]?.aiProfile ?? null },
				]);
				expect(result.winnerId, `seed ${result.seed}`).not.toBeNull();
				expect(result.victoryReason, `seed ${result.seed}`).toBe("elimination");
				expect(result.rounds).toBeGreaterThanOrEqual(1);
				expect(result.rounds).toBeLessThan(250);
				expect(result.turns).toBeGreaterThanOrEqual(1);
				expect(result.turns).toBeLessThan(800);
				expect(result.transitions).toBeLessThan(SIMULATION_TRANSITION_LIMIT);
				expect(
					result.finalCredits.every((credits) => Number.isFinite(credits) && credits >= 0),
				).toBe(true);
				expect(result.actionsByProfile[seats[0]?.aiProfile ?? "conservative"]).toBeGreaterThan(0);
				expect(result.actionsByProfile[seats[1]?.aiProfile ?? "conservative"]).toBeGreaterThan(0);
			}
		}
	});

	it("finishes 4p all-AI and mixed Human-vs-AI matches without deadlocks", () => {
		const lineups: readonly { seats: AiSimulationSeat[]; aiSeats: number; humanSeats: number }[] = [
			{
				seats: [ai("conservative"), ai("aggressive"), ai("conservative"), ai("aggressive")],
				aiSeats: 4,
				humanSeats: 0,
			},
			{
				seats: [human("Commander 1"), ai("aggressive"), human("Commander 3"), ai("conservative")],
				aiSeats: 2,
				humanSeats: 2,
			},
			{
				seats: [human(), human(), human(), ai("conservative")],
				aiSeats: 1,
				humanSeats: 3,
			},
		];
		for (const lineup of lineups) {
			for (const seed of MIXED_SEEDS) {
				const result = simulateAiMatch(seed, lineup.seats);
				expect(result.playerCount).toBe(4);
				expect(result.aiSeats).toBe(lineup.aiSeats);
				expect(result.humanSeats).toBe(lineup.humanSeats);
				expect(result.winnerId, `seed ${seed}`).not.toBeNull();
				expect(result.victoryReason, `seed ${seed}`).toBe("elimination");
				expect(result.rounds).toBeLessThan(250);
				expect(result.turns).toBeLessThan(800);
				expect(result.transitions).toBeLessThan(SIMULATION_TRANSITION_LIMIT);
			}
		}
	});

	it("completes 2p Human-vs-AI and 3p mixed lineups", () => {
		const twoPlayer = simulateAiMatch(9, [human(), ai("conservative")]);
		expect(twoPlayer.aiSeats).toBe(1);
		expect(twoPlayer.humanSeats).toBe(1);
		expect(twoPlayer.victoryReason).toBe("elimination");
		expect(twoPlayer.actionsByProfile.conservative).toBeGreaterThan(0);
		expect(twoPlayer.actionsByProfile.aggressive).toBe(0);

		const threePlayer = simulateAiMatch(21, [human(), ai("aggressive"), ai("conservative")]);
		expect(threePlayer.playerCount).toBe(3);
		expect(threePlayer.aiSeats).toBe(2);
		expect(threePlayer.humanSeats).toBe(1);
		expect(threePlayer.victoryReason).toBe("elimination");
	});

	it("is deterministic for a fixed seed and lineup", () => {
		const seats = [ai("conservative"), human(), ai("aggressive")];
		expect(simulateAiMatch(42, seats)).toEqual(simulateAiMatch(42, seats));
		expect(simulateAiMatch(7, [ai("aggressive"), ai("conservative")])).toEqual(
			simulateAiMatch(7, [ai("aggressive"), ai("conservative")]),
		);
	});

	it("completes AI matches with auctions and trades and never deadlocks on pass-heavy seeds", () => {
		const results = MIXED_SEEDS.map((seed) =>
			simulateAiMatch(seed, [ai("conservative"), ai("aggressive"), human(), ai("conservative")]),
		);
		expect(results.reduce((sum, result) => sum + result.auctions, 0)).toBeGreaterThan(0);
		expect(results.reduce((sum, result) => sum + result.trades, 0)).toBeGreaterThan(0);
		for (const result of results) {
			expect(result.winnerId, `seed ${result.seed}`).not.toBeNull();
			expect(result.victoryReason).toBe("elimination");
			expect(result.transitions).toBeLessThan(SIMULATION_TRANSITION_LIMIT);
			expect(result.finalCredits.every((credits) => credits >= 0)).toBe(true);
		}
	});

	it("rejects invalid seat counts", () => {
		expect(() => simulateAiMatch(1, [ai("conservative")])).toThrow(RangeError);
		expect(() =>
			simulateAiMatch(1, [
				ai("conservative"),
				ai("aggressive"),
				ai("conservative"),
				ai("aggressive"),
				ai("conservative"),
			]),
		).toThrow(RangeError);
	});
});
