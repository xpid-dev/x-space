import { describe, expect, it } from "vitest";
import { MAX_ROLLS, playMatch, type SimOutcome, seat } from "./simHarness";

function assertFinished(outcome: SimOutcome, seed: number): void {
	expect(outcome.winner, `seed ${seed}`).not.toBeNull();
	expect(outcome.turnLimitDecided, `seed ${seed}`).toBe(false);
	expect(outcome.rolls, `seed ${seed}`).toBeLessThan(MAX_ROLLS);
	expect(outcome.rounds, `seed ${seed}`).toBeLessThanOrEqual(120);
}

/** Quick Start must actually deal before play: exactly 2 free properties
 *  per player at creation, with the requested modifier regime recorded. */
function assertQuickStartDealt(outcome: SimOutcome, playerCount: number, seed: number): void {
	expect(outcome.modifiers.quickStart, `seed ${seed}`).toBe(true);
	expect(outcome.initialProperties, `seed ${seed}`).toBe(2 * playerCount);
}

/** Turn Limit matches end by elimination (rounds <= 20) or by the
 *  round-21 net-worth decision — never by hitting MAX_ROLLS. */
function assertTurnLimitFinished(outcome: SimOutcome, seed: number): void {
	expect(outcome.modifiers.turnLimit, `seed ${seed}`).toBe(true);
	expect(outcome.rolls, `seed ${seed}`).toBeLessThan(MAX_ROLLS);
	if (outcome.turnLimitDecided) {
		expect(outcome.rounds, `seed ${seed}`).toBe(21);
	} else {
		expect(outcome.winner, `seed ${seed}`).not.toBeNull();
		expect(outcome.rounds, `seed ${seed}`).toBeLessThanOrEqual(20);
	}
}

function runTurnLimitSeeds(seeds: number[], run: (seed: number) => SimOutcome): number {
	let decided = 0;
	for (const seed of seeds) {
		const outcome = run(seed);
		assertTurnLimitFinished(outcome, seed);
		if (outcome.turnLimitDecided) decided += 1;
	}
	return decided;
}

/** Run 10 seeds per test so each stays far under the 5s Vitest ceiling;
 *  `playMatch` asserts state invariants after every transition. */
function runSeeds(
	seeds: number[],
	run: (seed: number) => SimOutcome,
): { maxRounds: number; maxRolls: number } {
	let maxRounds = 0;
	let maxRolls = 0;
	for (const seed of seeds) {
		const outcome = run(seed);
		assertFinished(outcome, seed);
		maxRounds = Math.max(maxRounds, outcome.rounds);
		maxRolls = Math.max(maxRolls, outcome.rolls);
	}
	return { maxRounds, maxRolls };
}

const range = (from: number, to: number): number[] =>
	Array.from({ length: to - from + 1 }, (_, i) => from + i);

describe("standard-match balance simulation (all modifiers OFF)", () => {
	it("2-player seeds 1–10 finish by elimination", () => {
		expect(runSeeds(range(1, 10), (seed) => playMatch(seed, 2)).maxRounds).toBeLessThanOrEqual(120);
	});
	it("2-player seeds 11–20 finish by elimination", () => {
		expect(runSeeds(range(11, 20), (seed) => playMatch(seed, 2)).maxRounds).toBeLessThanOrEqual(
			120,
		);
	});
	it("2-player seeds 21–30 finish by elimination", () => {
		expect(runSeeds(range(21, 30), (seed) => playMatch(seed, 2)).maxRounds).toBeLessThanOrEqual(
			120,
		);
	});
	it("4-player seeds 101–110 finish by elimination", () => {
		expect(runSeeds(range(101, 110), (seed) => playMatch(seed, 4)).maxRounds).toBeLessThanOrEqual(
			120,
		);
	});
	it("4-player seeds 111–120 finish by elimination", () => {
		expect(runSeeds(range(111, 120), (seed) => playMatch(seed, 4)).maxRounds).toBeLessThanOrEqual(
			120,
		);
	});
	it("4-player seeds 121–130 finish by elimination", () => {
		expect(runSeeds(range(121, 130), (seed) => playMatch(seed, 4)).maxRounds).toBeLessThanOrEqual(
			120,
		);
	});
});

describe("AI match simulations", () => {
	it("Human-vs-AI 2-player seeds 201–210 finish by elimination", () => {
		runSeeds(range(201, 210), (seed) =>
			playMatch(seed, 2, [seat(0, "human"), seat(1, "ai", "aggressive")]),
		);
	});
	it("Human-vs-AI 2-player seeds 211–220 finish by elimination", () => {
		runSeeds(range(211, 220), (seed) =>
			playMatch(seed, 2, [seat(0, "human"), seat(1, "ai", "aggressive")]),
		);
	});
	it("Human-vs-AI 2-player seeds 221–230 finish by elimination", () => {
		runSeeds(range(221, 230), (seed) =>
			playMatch(seed, 2, [seat(0, "human"), seat(1, "ai", "aggressive")]),
		);
	});
	it("All-AI 4-player mixed-profile seeds 301–310 finish by elimination", () => {
		runSeeds(range(301, 310), (seed) =>
			playMatch(seed, 4, [
				seat(0, "ai", "conservative"),
				seat(1, "ai", "aggressive"),
				seat(2, "ai", "conservative"),
				seat(3, "ai", "aggressive"),
			]),
		);
	});
	it("All-AI 4-player mixed-profile seeds 311–320 finish by elimination", () => {
		runSeeds(range(311, 320), (seed) =>
			playMatch(seed, 4, [
				seat(0, "ai", "conservative"),
				seat(1, "ai", "aggressive"),
				seat(2, "ai", "conservative"),
				seat(3, "ai", "aggressive"),
			]),
		);
	});
	it("AI pilots take over under Hostile Takeover without deadlocking", () => {
		for (const seed of range(401, 410)) {
			const outcome = playMatch(seed, 2, [seat(0, "human"), seat(1, "ai", "aggressive")], true);
			expect(outcome.winner, `seed ${seed}`).not.toBeNull();
			expect(outcome.rolls, `seed ${seed}`).toBeLessThan(MAX_ROLLS);
		}
	});
});

describe("Fast-Pace Modifiers simulation", () => {
	it("Quick Start 2-player seeds 601-610 deal 2 free properties per player", () => {
		for (const seed of range(601, 610)) {
			const outcome = playMatch(seed, 2, undefined, { quickStart: true });
			assertFinished(outcome, seed);
			assertQuickStartDealt(outcome, 2, seed);
			expect(outcome.modifiers.turnLimit, `seed ${seed}`).toBe(false);
		}
	});
	it("Quick Start 4-player seeds 611-620 deal 2 free properties per player", () => {
		for (const seed of range(611, 620)) {
			const outcome = playMatch(seed, 4, undefined, { quickStart: true });
			assertFinished(outcome, seed);
			assertQuickStartDealt(outcome, 4, seed);
		}
	});
	it("Turn Limit 2-player seeds 701-710 terminate by round 21 at the latest", () => {
		expect(
			runTurnLimitSeeds(range(701, 710), (seed) =>
				playMatch(seed, 2, undefined, { turnLimit: true }),
			),
		).toBeGreaterThan(0);
	});
	it("Turn Limit 4-player seeds 711-720 terminate by round 21 at the latest", () => {
		expect(
			runTurnLimitSeeds(range(711, 720), (seed) =>
				playMatch(seed, 4, undefined, { turnLimit: true }),
			),
		).toBeGreaterThan(0);
	});
	it("all Fast-Pace modifiers 2-player seeds 721-730 terminate cleanly", () => {
		for (const seed of range(721, 730)) {
			const outcome = playMatch(seed, 2, [seat(0, "human"), seat(1, "ai", "aggressive")], {
				quickStart: true,
				turnLimit: true,
				hostileTakeover: true,
			});
			assertTurnLimitFinished(outcome, seed);
			assertQuickStartDealt(outcome, 2, seed);
			expect(outcome.modifiers.hostileTakeover, `seed ${seed}`).toBe(true);
		}
	});
	it("Quick Start + Turn Limit 4-player All-AI seeds 731-740 terminate cleanly", () => {
		for (const seed of range(731, 740)) {
			const outcome = playMatch(
				seed,
				4,
				[
					seat(0, "ai", "conservative"),
					seat(1, "ai", "aggressive"),
					seat(2, "ai", "conservative"),
					seat(3, "ai", "aggressive"),
				],
				{ quickStart: true, turnLimit: true },
			);
			assertTurnLimitFinished(outcome, seed);
			assertQuickStartDealt(outcome, 4, seed);
		}
	});
});
