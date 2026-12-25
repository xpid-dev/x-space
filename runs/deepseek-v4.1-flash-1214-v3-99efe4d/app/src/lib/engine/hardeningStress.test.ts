import { describe, expect, it } from "vitest";
import { type AiSimulationSeat, simulateAiMatch } from "./aiSimulation";
import { BOARD } from "./board";
import { TURN_LIMIT_ROUNDS } from "./modifiers";
import { SIMULATION_TRANSITION_LIMIT, type SimulationResult, simulateMatch } from "./simulation";
import type { GameState } from "./types";

const COUNTS = [2, 3, 4] as const;
const SEEDS = Array.from({ length: 20 }, (_, index) => index + 1);
const FAST_SEEDS = SEEDS.map((seed) => seed + 100);
const FAST_MODIFIERS = { quickStart: true, turnLimit: true, hostileTakeover: true };

function expectStateInvariants(state: GameState, label: string): void {
	const ids = new Set(state.players.map((player) => player.id));
	expect(ids.size, `${label}: unique players`).toBe(state.players.length);
	expect(state.players.length, `${label}: player count`).toBeGreaterThanOrEqual(2);
	expect(state.players.length, `${label}: player count`).toBeLessThanOrEqual(4);
	expect(state.currentPlayerIndex, `${label}: current index`).toBeGreaterThanOrEqual(0);
	expect(state.currentPlayerIndex, `${label}: current index`).toBeLessThan(state.players.length);
	expect(Number.isInteger(state.round), `${label}: round`).toBe(true);
	expect(state.round, `${label}: round`).toBeGreaterThanOrEqual(1);
	for (const player of state.players) {
		expect(Number.isFinite(player.credits), `${label}: p${player.id} credits`).toBe(true);
		expect(player.credits, `${label}: p${player.id} credits`).toBeGreaterThanOrEqual(0);
		expect(Number.isInteger(player.position), `${label}: p${player.id} position`).toBe(true);
		expect(player.position, `${label}: p${player.id} position`).toBeGreaterThanOrEqual(0);
		expect(player.position, `${label}: p${player.id} position`).toBeLessThan(BOARD.length);
		expect(
			player.heldThrusters.every((id) => typeof id === "string" && id.length > 0),
			`${label}: p${player.id} thrusters`,
		).toBe(true);
	}
	for (const [index, entry] of state.ownership.entries()) {
		if (!entry) continue;
		expect(ids.has(entry.ownerId), `${label}: owner of ${index}`).toBe(true);
		expect(Number.isInteger(entry.level), `${label}: level of ${index}`).toBe(true);
		expect(entry.level, `${label}: level of ${index}`).toBeGreaterThanOrEqual(0);
		expect(entry.level, `${label}: level of ${index}`).toBeLessThanOrEqual(4);
		expect(typeof entry.mortgaged, `${label}: mortgage of ${index}`).toBe("boolean");
	}
	if (state.debt) {
		expect(Number.isFinite(state.debt.amount), `${label}: debt amount`).toBe(true);
		expect(state.debt.amount, `${label}: debt amount`).toBeGreaterThanOrEqual(0);
	}
	if (state.pendingAuction) {
		expect(Number.isFinite(state.pendingAuction.currentBid), `${label}: auction bid`).toBe(true);
		expect(state.pendingAuction.currentBid, `${label}: auction bid`).toBeGreaterThanOrEqual(0);
	}
	if (state.pendingTrade) {
		const offer = state.pendingTrade.offer;
		for (const value of [offer.creditsFromProposer, offer.creditsFromRecipient]) {
			expect(Number.isFinite(value), `${label}: trade credits`).toBe(true);
			expect(value, `${label}: trade credits`).toBeGreaterThanOrEqual(0);
		}
	}
	if (state.phase === "game-over") {
		expect(state.winnerId, `${label}: winner`).not.toBeNull();
		expect(ids.has(state.winnerId ?? -1), `${label}: winner id`).toBe(true);
		expect(state.victoryReason, `${label}: victory reason`).not.toBeNull();
	}
}

function expectCompleted(
	result: SimulationResult,
	label: string,
	options: { allowTurnLimit?: boolean } = {},
): void {
	expect(result.winnerId, `${label}: winner`).not.toBeNull();
	const reason = result.victoryReason;
	expect(
		reason === "elimination" || (options.allowTurnLimit && reason === "turn-limit"),
		`${label}: victory reason ${reason}`,
	).toBe(true);
	expect(result.rounds, `${label}: rounds`).toBeGreaterThanOrEqual(1);
	expect(result.turns, `${label}: turns`).toBeGreaterThanOrEqual(1);
	expect(result.transitions, `${label}: transitions`).toBeLessThan(SIMULATION_TRANSITION_LIMIT);
	expect(result.finalCredits, `${label}: final credits count`).toHaveLength(result.playerCount);
	for (const credits of result.finalCredits) {
		expect(Number.isFinite(credits), `${label}: finite credits`).toBe(true);
		expect(credits, `${label}: nonnegative credits`).toBeGreaterThanOrEqual(0);
	}
	if (reason === "turn-limit") {
		expect(result.rounds, `${label}: turn-limit rounds`).toBeLessThanOrEqual(TURN_LIMIT_ROUNDS);
	}
}

function human(name = "Human"): AiSimulationSeat {
	return { controller: "human", aiProfile: null, name };
}

function ai(profile: "conservative" | "aggressive"): AiSimulationSeat {
	return { controller: "ai", aiProfile: profile, name: `${profile} pilot` };
}

const MIXED_LINEUPS: readonly { label: string; seats: AiSimulationSeat[] }[] = [
	{ label: "2p human-conservative", seats: [human(), ai("conservative")] },
	{ label: "2p human-aggressive", seats: [human(), ai("aggressive")] },
	{ label: "3p human-mixed", seats: [human(), ai("conservative"), ai("aggressive")] },
	{
		label: "4p mixed-roster",
		seats: [human(), ai("aggressive"), human("Human 2"), ai("conservative")],
	},
];
const MIXED_SEEDS = Array.from({ length: 10 }, (_, index) => index + 201);

describe("hardening stress simulations", () => {
	for (const count of COUNTS) {
		it(`completes 20 seeded ${count}p standard matches with finite balances`, () => {
			let auctions = 0;
			let trades = 0;
			for (const seed of SEEDS) {
				const label = `standard ${count}p seed ${seed}`;
				const result = simulateMatch(seed, count, (state) => expectStateInvariants(state, label));
				expectCompleted(result, label);
				auctions += result.auctions;
				trades += result.trades;
			}
			expect(auctions).toBeGreaterThan(0);
			expect(trades).toBeGreaterThan(0);
			if (count === 4) expect(simulateMatch(7, 4)).toEqual(simulateMatch(7, 4));
		});

		it(`completes 20 seeded ${count}p Fast-Pace Modifier matches including turn limits`, () => {
			for (const seed of FAST_SEEDS) {
				const label = `fast-pace ${count}p seed ${seed}`;
				const result = simulateMatch(seed, count, (state) => expectStateInvariants(state, label), {
					modifiers: FAST_MODIFIERS,
				});
				expectCompleted(result, label, { allowTurnLimit: true });
				expect(result.rounds, `${label}: round cap`).toBeLessThanOrEqual(TURN_LIMIT_ROUNDS);
			}
			if (count === 3) {
				expect(simulateMatch(107, 3, undefined, { modifiers: FAST_MODIFIERS })).toEqual(
					simulateMatch(107, 3, undefined, { modifiers: FAST_MODIFIERS }),
				);
			}
		});
	}

	for (const lineup of MIXED_LINEUPS) {
		it(`completes 10 mixed ${lineup.label} matches with auctions and trades`, () => {
			let auctions = 0;
			let trades = 0;
			for (const seed of MIXED_SEEDS) {
				const label = `mixed ${lineup.label} seed ${seed}`;
				const result = simulateAiMatch(seed, lineup.seats, (state) =>
					expectStateInvariants(state, label),
				);
				expectCompleted(result, label);
				expect(result.playerCount).toBe(lineup.seats.length);
				expect(result.aiSeats).toBe(lineup.seats.filter((seat) => seat.controller === "ai").length);
				for (const profile of ["conservative", "aggressive"] as const) {
					const used = lineup.seats.some((seat) => seat.aiProfile === profile);
					if (used) expect(result.actionsByProfile[profile]).toBeGreaterThan(0);
				}
				auctions += result.auctions;
				trades += result.trades;
			}
			expect(auctions).toBeGreaterThan(0);
			expect(trades).toBeGreaterThan(0);
			if (lineup.label === "3p human-mixed") {
				expect(simulateAiMatch(203, lineup.seats)).toEqual(simulateAiMatch(203, lineup.seats));
			}
		});
	}

	it("completes mixed Human/AI Fast-Pace matches with modifiers and full invariants", () => {
		const lineups: readonly AiSimulationSeat[][] = [
			[human(), ai("aggressive")],
			[human(), ai("conservative"), human("Human 2"), ai("aggressive")],
		];
		const seeds = Array.from({ length: 5 }, (_, index) => index + 301);
		for (const seats of lineups) {
			for (const seed of seeds) {
				const label = `mixed fast-pace ${seats.length}p seed ${seed}`;
				const result = simulateAiMatch(
					seed,
					seats,
					(state) => expectStateInvariants(state, label),
					{ modifiers: FAST_MODIFIERS },
				);
				expectCompleted(result, label, { allowTurnLimit: true });
				expect(result.rounds, `${label}: round cap`).toBeLessThanOrEqual(TURN_LIMIT_ROUNDS);
			}
		}
	});
});
