/**
 * Balance simulation suite (M4): 50+ seeded STANDARD matches — all optional
 * Speed Modifiers OFF — verifying every match finishes cleanly by elimination
 * with zero crashes, zero infinite loops, and no hidden round caps.
 *
 * Each seed is its own parameterized test (tight diagnostics, no single-test
 * timeout blowup). The aggregate test declared last reads the collected
 * results and guards the economy curve from both sides: a median that races
 * toward zero turns means blowout luck, a max pinned at the budget means the
 * Mission Grant inflation is stalling standard matches.
 */
import { describe, expect, it } from "vitest";
import { type MatchResult, runMatch, SIM_TURN_BUDGET } from "./simulation";

/** Deterministic seed spreads (odd multipliers avoid power-of-two alignment). */
const SEEDS_2P: readonly number[] = Array.from({ length: 25 }, (_, i) => 100_003 + i * 7_919);
const SEEDS_4P: readonly number[] = Array.from({ length: 25 }, (_, i) => 200_003 + i * 104_729);

/** Collected by the per-seed tests; read by the aggregate test (runs last). */
const collected: MatchResult[] = [];

function assertCleanFinish(result: MatchResult): void {
	collected.push(result);
	expect(result.completed, `seed ${result.seed} stalled at turn ${result.turns}`).toBe(true);
	expect(result.winner).not.toBeNull();
	expect(result.winner).toBeGreaterThanOrEqual(0);
	expect(result.winner).toBeLessThan(result.players);
	// Elimination victory: exactly (players - 1) pilots went bankrupt.
	expect(result.eliminations).toBe(result.players - 1);
	// Progress happened, and no hidden cap was hit.
	expect(result.turns).toBeGreaterThan(0);
	expect(result.turns).toBeLessThanOrEqual(SIM_TURN_BUDGET);
}

describe("balance simulation — 2-player standard matches (modifiers OFF)", () => {
	for (const seed of SEEDS_2P) {
		it(`seed ${seed} finishes by elimination within the turn budget`, () => {
			assertCleanFinish(runMatch(seed, 2));
		});
	}
});

describe("balance simulation — 4-player standard matches (modifiers OFF)", () => {
	for (const seed of SEEDS_4P) {
		it(`seed ${seed} finishes by elimination within the turn budget`, () => {
			assertCleanFinish(runMatch(seed, 4));
		});
	}
});

describe("simulation integrity", () => {
	it("the same seed replays identically (full determinism)", () => {
		const first = runMatch(424_242, 2);
		const second = runMatch(424_242, 2);
		expect(second).toEqual(first);
	});

	it("aggregate economy curve: healthy median and max across all seeds", () => {
		expect(collected).toHaveLength(SEEDS_2P.length + SEEDS_4P.length);
		expect(collected.length).toBeGreaterThanOrEqual(50);
		const turns = collected.map((result) => result.turns).sort((a, b) => a - b);
		const median = turns[Math.floor(turns.length / 2)];
		const max = turns[turns.length - 1];
		const min = turns[0];
		const lines = collected.map(
			(result) =>
				`  ${result.players}p seed ${result.seed}: winner=${result.winner} turns=${result.turns} rounds=${result.rounds}`,
		);
		console.info(`[balance] ${collected.length} standard matches\n${lines.join("\n")}`);
		console.info(
			`[balance] turns — min=${min} median=${median} max=${max} (budget ${SIM_TURN_BUDGET})`,
		);
		// Blowout guard: no match may end in a couple of turns (luck-driven
		// annihilation would signal a broken rent curve).
		expect(min).toBeGreaterThanOrEqual(8);
		// Stall guard: the median must sit far below the budget — a standard
		// match that routinely grinds toward 150 turns is not a 10–20 minute
		// human match, and the economy needs tuning (or a documented
		// escalation rule), not a looser cap.
		expect(median).toBeLessThanOrEqual(90);
		expect(max).toBeLessThanOrEqual(SIM_TURN_BUDGET);
	});
});
