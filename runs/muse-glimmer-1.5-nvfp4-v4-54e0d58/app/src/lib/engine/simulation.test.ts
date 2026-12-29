import { describe, expect, it } from "vitest";
import { playAiMatch, playMatch, SIMULATION_STEP_CEILING } from "./simulation";
import type { SpeedModifiers } from "./types";

describe("standard-match balance simulation (all Speed Modifiers OFF)", () => {
	for (const playerCount of [2, 4] as const) {
		for (let seed = 1; seed <= 30; seed++) {
			it(`${playerCount}-player seed ${seed} finishes by elimination`, () => {
				const result = playMatch(seed, playerCount);
				expect(result.winnerId).not.toBeNull();
				const survivors = result.finalState.players.filter((p) => !p.bankrupt);
				expect(survivors).toHaveLength(1);
				expect(survivors[0]?.id).toBe(result.winnerId);
				expect(result.finalState.winnerId).toBe(result.winnerId);
				expect(result.turns).toBeLessThanOrEqual(SIMULATION_STEP_CEILING);
				expect(result.rolls).toBeGreaterThan(0);
				expect(result.rounds).toBeGreaterThanOrEqual(1);
				// Pace target (10-20 minute human match): no seed may crawl
				// into triple-digit rounds. Observed max is 58 rounds / 150
				// turns across seeds 1-90 after the rent escalation fix.
				expect(result.rounds).toBeLessThanOrEqual(60);
				expect(result.turns).toBeLessThanOrEqual(200);
			});
		}
	}

	it("rejects a seat list that does not match the player count", () => {
		expect(() => playAiMatch(1, 2, ["aggressive"])).toThrow();
	});

	it("average match length stays inside the 10-20 minute pace target", () => {
		for (const playerCount of [2, 4] as const) {
			const rounds: number[] = [];
			for (let seed = 1; seed <= 30; seed++) rounds.push(playMatch(seed, playerCount).rounds);
			const avg = rounds.reduce((sum, r) => sum + r, 0) / rounds.length;
			// Observed: 2p avg 14.7, 4p avg 26.0 rounds.
			expect(avg, `${playerCount}-player average rounds`).toBeLessThanOrEqual(
				playerCount === 2 ? 20 : 35,
			);
		}
	});
});

describe("AI balance simulations (modifiers OFF)", () => {
	const seatSets: {
		label: string;
		playerCount: 2 | 4;
		seats: ("conservative" | "aggressive" | null)[];
	}[] = [
		{ label: "human vs aggressive", playerCount: 2, seats: [null, "aggressive"] },
		{ label: "conservative vs aggressive", playerCount: 2, seats: ["conservative", "aggressive"] },
		{ label: "all-AI", playerCount: 2, seats: ["conservative", "aggressive"] },
		{
			label: "all-AI 4p",
			playerCount: 4,
			seats: ["conservative", "aggressive", "conservative", "aggressive"],
		},
		{
			label: "human vs 3 AI",
			playerCount: 4,
			seats: [null, "aggressive", "conservative", "aggressive"],
		},
	];
	for (const { label, playerCount, seats } of seatSets) {
		for (let seed = 1; seed <= 10; seed++) {
			it(`${label} seed ${seed} finishes by elimination`, () => {
				const result = playAiMatch(seed, playerCount, seats);
				expect(result.winnerId).not.toBeNull();
				const survivors = result.finalState.players.filter((p) => !p.bankrupt);
				expect(survivors).toHaveLength(1);
				expect(survivors[0]?.id).toBe(result.winnerId);
				expect(result.finalState.winnerId).toBe(result.winnerId);
				expect(result.turns).toBeLessThanOrEqual(SIMULATION_STEP_CEILING);
				expect(result.rolls).toBeGreaterThan(0);
				expect(result.rounds).toBeLessThanOrEqual(60);
				expect(result.turns).toBeLessThanOrEqual(200);
			});
		}
	}

	it("auctions and trades are exercised across mixed seats with no negative balances", () => {
		let auctions = 0;
		let trades = 0;
		for (let seed = 1; seed <= 10; seed++) {
			const result = playAiMatch(seed, 4, [null, "aggressive", "conservative", "aggressive"]);
			expect(result.finalState.players.every((p) => p.credits >= 0)).toBe(true);
			expect(result.finalState.players.every((p) => Number.isInteger(p.credits))).toBe(true);
			auctions += result.finalState.log.filter((e) => e.kind === "auction").length;
			trades += result.finalState.log.filter((e) => e.kind === "trade").length;
		}
		expect(auctions).toBeGreaterThan(0);
		expect(trades).toBeGreaterThan(0);
	});

	it("all-human greedy matches exercise auctions too", () => {
		let auctions = 0;
		for (let seed = 1; seed <= 10; seed++) {
			auctions += playMatch(seed, 2).finalState.log.filter((e) => e.kind === "auction").length;
		}
		expect(auctions).toBeGreaterThan(0);
	});

	it("AI seats keep their configured controller and profile", () => {
		const result = playAiMatch(1, 2, [null, "aggressive"]);
		expect(result.finalState.players[0]).toMatchObject({ controller: "human", aiProfile: null });
		expect(result.finalState.players[1]).toMatchObject({
			controller: "ai",
			aiProfile: "aggressive",
		});
	});
});

describe("stress matrix: 135 seeded matches across counts, seat mixes and modifiers", () => {
	const modifierSets: { label: string; modifiers: Partial<SpeedModifiers> }[] = [
		{ label: "standard", modifiers: {} },
		{ label: "quickStart", modifiers: { quickStart: true } },
		{ label: "hostileTakeover", modifiers: { hostileTakeover: true } },
		{ label: "turnLimit", modifiers: { turnLimit: true } },
		{
			label: "all modifiers",
			modifiers: { quickStart: true, turnLimit: true, hostileTakeover: true },
		},
	];
	const seatSets: Record<
		2 | 3 | 4,
		{ mixed: ("conservative" | "aggressive" | null)[]; allAi: ("conservative" | "aggressive")[] }
	> = {
		2: { mixed: [null, "aggressive"], allAi: ["conservative", "aggressive"] },
		3: {
			mixed: [null, "aggressive", "conservative"],
			allAi: ["conservative", "aggressive", "conservative"],
		},
		4: {
			mixed: [null, "aggressive", "conservative", "aggressive"],
			allAi: ["conservative", "aggressive", "conservative", "aggressive"],
		},
	};
	for (const playerCount of [2, 3, 4] as const) {
		for (const { label, modifiers } of modifierSets) {
			it(`${playerCount}p all-human ${label} finishes cleanly (3 seeds)`, () => {
				for (const seed of [201, 202, 203]) {
					const result = playMatch(seed, playerCount, modifiers);
					assertCleanFinish(result, modifiers.turnLimit ? 21 : 60, modifiers.turnLimit === true);
				}
			});
			it(`${playerCount}p mixed ${label} finishes cleanly (3 seeds)`, () => {
				for (const seed of [201, 202, 203]) {
					const result = playAiMatch(seed, playerCount, seatSets[playerCount].mixed, modifiers);
					assertCleanFinish(result, modifiers.turnLimit ? 21 : 60, modifiers.turnLimit === true);
				}
			});
			it(`${playerCount}p all-AI ${label} finishes cleanly (3 seeds)`, () => {
				for (const seed of [201, 202, 203]) {
					const result = playAiMatch(seed, playerCount, seatSets[playerCount].allAi, modifiers);
					assertCleanFinish(result, modifiers.turnLimit ? 21 : 60, modifiers.turnLimit === true);
				}
			});
		}
	}

	it("replays deterministically: same seed + seats + modifiers, same outcome", () => {
		const modifiers = { quickStart: true, hostileTakeover: true };
		const first = playAiMatch(42, 4, seatSets[4].mixed, modifiers);
		const second = playAiMatch(42, 4, seatSets[4].mixed, modifiers);
		expect(second.winnerId).toBe(first.winnerId);
		expect(second.turns).toBe(first.turns);
		expect(second.rounds).toBe(first.rounds);
		expect(second.finalState.log.map((e) => e.message)).toEqual(
			first.finalState.log.map((e) => e.message),
		);
	});
});

function assertCleanFinish(
	result: ReturnType<typeof playMatch>,
	maxRounds: number,
	turnLimit = false,
): void {
	expect(result.winnerId).not.toBeNull();
	if (!turnLimit) {
		// Elimination finish: exactly one survivor, the winner. A Turn
		// Limit finish instead crowns the richest player mid-game, so
		// several solvent players may remain.
		const survivors = result.finalState.players.filter((p) => !p.bankrupt);
		expect(survivors).toHaveLength(1);
		expect(survivors[0]?.id).toBe(result.winnerId);
	}
	expect(result.turns).toBeLessThanOrEqual(SIMULATION_STEP_CEILING);
	expect(result.rounds).toBeLessThanOrEqual(maxRounds);
	expect(result.finalState.players.every((p) => Number.isInteger(p.credits))).toBe(true);
	expect(result.finalState.players.every((p) => Number.isFinite(p.credits) && p.credits >= 0)).toBe(
		true,
	);
	expect(result.finalState.pendingAction).toBeNull();
	expect(result.finalState.pendingTrade).toBeNull();
}
