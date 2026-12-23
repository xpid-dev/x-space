/**
 * AI balance simulation suite (M6): headless Human-vs-AI and All-AI standard
 * matches — every seat configured through the REAL per-seat controller/
 * profile fields — verifying zero crashes, zero deadlocks, and clean
 * elimination finishes well inside the turn budget (no hidden round caps).
 *
 * AI seats play through the pure decision engine (chooseAiAction /
 * applyAiAction); "human" seats fall back to the standard deterministic
 * policy, so a Human-vs-AI match is fully reproducible from its seed.
 */
import { describe, expect, it } from "vitest";
import { type AiSeatConfig, type MatchResult, runAiMatch, SIM_TURN_BUDGET } from "./simulation";
import type { AiProfile } from "./types";

/** Deterministic seed spreads (odd multipliers avoid power-of-two alignment). */
const SEEDS: readonly number[] = Array.from({ length: 15 }, (_, i) => 600_003 + i * 15_487);

function seat(
	name: string,
	controller: "human" | "ai",
	aiProfile: AiProfile = "conservative",
): AiSeatConfig {
	return { name, controller, aiProfile };
}

function assertCleanFinish(result: MatchResult, label: string): void {
	expect(result.completed, `${label} seed ${result.seed} stalled at turn ${result.turns}`).toBe(
		true,
	);
	expect(result.winner).not.toBeNull();
	expect(result.winner).toBeGreaterThanOrEqual(0);
	expect(result.winner).toBeLessThan(result.players);
	expect(result.eliminations).toBe(result.players - 1);
	expect(result.turns).toBeGreaterThan(0);
	expect(result.turns).toBeLessThanOrEqual(SIM_TURN_BUDGET);
}

describe("All-AI spectator matches (both profiles, 2 and 4 seats)", () => {
	it("every all-AI match finishes by elimination within the budget", () => {
		const results: MatchResult[] = [];
		for (const seed of SEEDS) {
			// Mixed profiles: conservative vs aggressive — the interesting case.
			results.push(
				runAiMatch(seed, [seat("Nova", "ai", "conservative"), seat("Orion", "ai", "aggressive")]),
			);
		}
		for (const result of results) assertCleanFinish(result, "2p mixed-profile");
	});

	it("four-seat all-AI matches finish cleanly", () => {
		for (const seed of SEEDS.slice(0, 8)) {
			const result = runAiMatch(seed, [
				seat("Nova", "ai", "conservative"),
				seat("Orion", "ai", "aggressive"),
				seat("Lyra", "ai", "conservative"),
				seat("Vega", "ai", "aggressive"),
			]);
			assertCleanFinish(result, "4p all-AI");
		}
	});

	it("all-conservative and all-aggressive rosters both complete (no deadlock)", () => {
		for (const profile of ["conservative", "aggressive"] as const) {
			const result = runAiMatch(777_001, [
				seat("Nova", "ai", profile),
				seat("Orion", "ai", profile),
			]);
			assertCleanFinish(result, `2p all-${profile}`);
		}
	});
});

describe("Human-vs-AI mixed matches", () => {
	it("human vs aggressive AI finishes cleanly in both seat orders", () => {
		for (const seed of SEEDS.slice(0, 8)) {
			assertCleanFinish(
				runAiMatch(seed, [seat("Nova", "human"), seat("Orion", "ai", "aggressive")]),
				"human-first",
			);
			assertCleanFinish(
				runAiMatch(seed, [seat("Nova", "ai", "aggressive"), seat("Orion", "human")]),
				"ai-first",
			);
		}
	});

	it("human vs conservative AI finishes cleanly", () => {
		for (const seed of SEEDS.slice(0, 8)) {
			assertCleanFinish(
				runAiMatch(seed, [seat("Nova", "human"), seat("Orion", "ai", "conservative")]),
				"vs-conservative",
			);
		}
	});

	it("three-seat mixed rosters finish cleanly", () => {
		for (const seed of SEEDS.slice(0, 6)) {
			assertCleanFinish(
				runAiMatch(seed, [
					seat("Nova", "human"),
					seat("Orion", "ai", "aggressive"),
					seat("Lyra", "ai", "conservative"),
				]),
				"3p mixed",
			);
		}
	});
});

describe("AI simulation integrity", () => {
	it("the same seed replays identically (full determinism)", () => {
		const seats = [seat("Nova", "ai", "conservative"), seat("Orion", "ai", "aggressive")];
		expect(runAiMatch(424_242, seats)).toEqual(runAiMatch(424_242, seats));
	});

	it("AI seats actually own property and act (the engine is not idle)", () => {
		const result = runAiMatch(31_337, [
			seat("Nova", "ai", "aggressive"),
			seat("Orion", "ai", "aggressive"),
		]);
		const ownedByAi = Object.keys(result.state.owners).length;
		expect(ownedByAi).toBeGreaterThan(0);
		// Aggressive pilots buy readily — the log must show purchases.
		const bought = result.state.log.filter((entry) => entry.text.includes("bought")).length;
		expect(bought).toBeGreaterThan(0);
	});

	it("aggregate curve: AI matches finish within a healthy band", () => {
		const turns: number[] = [];
		for (const seed of SEEDS) {
			const result = runAiMatch(seed, [
				seat("Nova", "ai", "conservative"),
				seat("Orion", "ai", "aggressive"),
			]);
			turns.push(result.turns);
		}
		turns.sort((a, b) => a - b);
		const median = turns[Math.floor(turns.length / 2)];
		const max = turns[turns.length - 1];
		console.info(
			`[ai-balance] turns — min=${turns[0]} median=${median} max=${max} (budget ${SIM_TURN_BUDGET})`,
		);
		// Blowout guard: no AI annihilation in a couple of turns.
		expect(turns[0]).toBeGreaterThanOrEqual(8);
		// Stall guard: the median sits far below the budget.
		expect(median).toBeLessThanOrEqual(110);
		expect(max).toBeLessThanOrEqual(SIM_TURN_BUDGET);
	});
});

describe("M7: auctions & trades in simulation", () => {
	const twoAi = () =>
		[seat("Nova", "ai", "conservative"), seat("Orion", "ai", "aggressive")] as const;

	it("exercises Orbital Auctions across the seed population", () => {
		let withAuction = 0;
		for (const seed of SEEDS) {
			const r = runAiMatch(seed, [...twoAi()]);
			if (r.state.log.some((e) => e.text.includes("Orbital Auction"))) withAuction += 1;
		}
		// Passing on unclaimed land is a default AI path — the gavel should be common.
		expect(withAuction).toBeGreaterThanOrEqual(Math.ceil(SEEDS.length / 2));
	});

	it("completes trades (the lifecycle voids only on elimination / match end)", () => {
		let settled = 0;
		for (const seed of SEEDS) {
			const r = runAiMatch(seed, [...twoAi()]);
			if (r.state.log.some((e) => e.text.includes("completed a trade"))) settled += 1;
		}
		// Pair-buyout proposals must actually settle — a valid offer is never voided.
		expect(settled).toBeGreaterThanOrEqual(1);
	});

	it("keeps Human-vs-AI mixes clean while exercising the gavel", () => {
		for (const seed of SEEDS.slice(0, 8)) {
			const r = runAiMatch(seed, [seat("Nova", "human"), seat("Orion", "ai", "aggressive")]);
			assertCleanFinish(r, "m7 mixed");
			for (const p of r.state.players) expect(p.credits).toBeGreaterThanOrEqual(0);
			expect(r.state.auction).toBeNull();
		}
	});

	it("never yields a negative balance or an open auction at match end", () => {
		for (const seed of SEEDS) {
			const r = runAiMatch(seed, [...twoAi()]);
			for (const p of r.state.players) expect(p.credits).toBeGreaterThanOrEqual(0);
			// A match only ends once every auction has settled.
			expect(r.state.auction).toBeNull();
		}
	});
});
