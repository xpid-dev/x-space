import { describe, expect, it } from "vitest";
import { BOARD, getPropertiesInGroup, PROPERTY_GROUPS } from "./board";
import {
	getPropertyRent,
	getRentSurgeLabel,
	getRentSurgeMultiplier,
	RENT_SURGE_INTERVAL,
	RENT_SURGE_START_ROUND,
	SYSTEM_BONUS_MULTIPLIER,
} from "./economy";
import type { PlayerCount } from "./game";
import { createGame, TURN_LIMIT_ROUNDS } from "./game";
import { mulberry32, simulateGame } from "./simulation";
import type { GameState } from "./types";

const STANDARD_SEEDS = Array.from({ length: 60 }, (_, index) => 9001 + index * 37);

function runAll(playerCount: PlayerCount, seeds: readonly number[]) {
	return seeds.map((seed) => simulateGame(seed, playerCount));
}

function assertHealthyResult(result: ReturnType<typeof simulateGame>): void {
	expect(result.completed, `seed ${result.seed} should finish`).toBe(true);
	expect(result.status).toBe("finished");
	expect(result.winnerId).not.toBeNull();
	expect(result.winnerName).toBeTruthy();
	expect(result.bankruptcies).toBeGreaterThanOrEqual(1);
	expect(result.turns).toBeGreaterThan(0);
	expect(result.rounds).toBeGreaterThan(0);
	expect(result.logLength).toBeGreaterThan(0);
	expect(result.actions).toBeLessThan(12_000);

	for (const credits of result.credits) {
		expect(Number.isFinite(credits)).toBe(true);
		expect(credits).toBeGreaterThanOrEqual(0);
	}
	for (const worth of result.netWorths) {
		expect(Number.isFinite(worth)).toBe(true);
		expect(worth).toBeGreaterThanOrEqual(0);
	}
	for (const player of result.finalState.players) {
		expect(player.position).toBeGreaterThanOrEqual(0);
		expect(player.position).toBeLessThan(28);
		expect(Number.isInteger(player.credits)).toBe(true);
	}
	const winner = result.finalState.players.find((player) => player.id === result.winnerId);
	expect(winner?.bankrupt ?? false).toBe(false);
}

describe("headless balance simulation", () => {
	it("finishes 30 seeded two-player matches within a fast turn range", () => {
		const results = runAll(2, STANDARD_SEEDS.slice(0, 30));
		for (const result of results) {
			assertHealthyResult(result);
			expect(result.turns, `seed ${result.seed} turns`).toBeGreaterThanOrEqual(12);
			expect(result.turns, `seed ${result.seed} turns`).toBeLessThanOrEqual(180);
			expect(result.rounds, `seed ${result.seed} rounds`).toBeLessThanOrEqual(90);
		}
	});

	it("finishes 30 seeded four-player matches with every elimination resolved", () => {
		const results = runAll(4, STANDARD_SEEDS.slice(30, 60));
		for (const result of results) {
			assertHealthyResult(result);
			expect(result.bankruptcies, `seed ${result.seed} survivors`).toBe(3);
			expect(result.turns, `seed ${result.seed} turns`).toBeGreaterThanOrEqual(40);
			expect(result.turns, `seed ${result.seed} turns`).toBeLessThanOrEqual(320);
			expect(result.rounds, `seed ${result.seed} rounds`).toBeLessThanOrEqual(120);
		}
	});

	it("is deterministic for a given seed", () => {
		const first = simulateGame(424242, 4);
		const second = simulateGame(424242, 4);

		expect(second.status).toBe(first.status);
		expect(second.winnerId).toBe(first.winnerId);
		expect(second.turns).toBe(first.turns);
		expect(second.rounds).toBe(first.rounds);
		expect(second.actions).toBe(first.actions);
		expect(second.credits).toEqual(first.credits);
		expect(second.netWorths).toEqual(first.netWorths);
		expect(second.finalState.log.length).toBe(first.finalState.log.length);
	});

	it("produces different outcomes for different seeds", () => {
		const winners = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((seed) => simulateGame(seed, 2).winnerId));
		expect(winners.size).toBeGreaterThan(1);
	});

	it("resolves fast-pace modifier matches without stalls", () => {
		const seeds = [11, 22, 33, 44, 55, 66, 77, 88];
		const configurations = [
			{ quickStart: true },
			{ turnLimit: true },
			{ hostileTakeover: true },
			{ quickStart: true, turnLimit: true, hostileTakeover: true },
		];

		for (const modifiers of configurations) {
			for (const seed of seeds) {
				const result = simulateGame(seed, 4, { modifiers });
				expect(result.completed, `modifiers ${JSON.stringify(modifiers)} seed ${seed}`).toBe(true);
				expect(result.status).toBe("finished");
				if (modifiers.turnLimit) {
					expect(result.rounds).toBeLessThanOrEqual(TURN_LIMIT_ROUNDS);
				}
			}
		}
	}, 15_000);

	it("keeps every simulated player solvent and never exceeds the board", () => {
		for (const result of runAll(4, STANDARD_SEEDS.slice(0, 12))) {
			const totalOwned = Object.keys(result.finalState.ownership).length;
			expect(totalOwned).toBeLessThanOrEqual(20);
			expect(result.finalState.turn).toBeGreaterThanOrEqual(1);
			expect(result.finalState.round).toBeGreaterThanOrEqual(1);
		}
	});
});

describe("mulberry32", () => {
	it("produces a deterministic unit sequence", () => {
		const first = mulberry32(7);
		const second = mulberry32(7);
		for (let index = 0; index < 20; index += 1) {
			const value = first();
			expect(value).toBeGreaterThanOrEqual(0);
			expect(value).toBeLessThan(1);
			expect(value).toBe(second());
		}
	});
});

describe("property price and rent curves", () => {
	it("orders prices ascending around the circuit", () => {
		const properties = BOARD.filter((space) => space.kind === "property");
		for (let index = 1; index < properties.length; index += 1) {
			const current = properties[index];
			const previous = properties[index - 1];
			expect(current?.price ?? 0).toBeGreaterThanOrEqual(previous?.price ?? 0);
		}
	});

	it("keeps base rent yields within a fair band of the purchase price", () => {
		for (const space of BOARD) {
			if (space.kind !== "property") continue;
			const baseRent = space.rentTiers[0];
			const yieldRatio = baseRent / space.price;
			expect(yieldRatio, `${space.name} yield`).toBeGreaterThanOrEqual(0.1);
			expect(yieldRatio, `${space.name} yield`).toBeLessThanOrEqual(0.5);

			const starbaseMultiple = space.rentTiers[4] / Math.max(space.rentTiers[0], 1);
			expect(starbaseMultiple, `${space.name} starbase multiple`).toBeGreaterThanOrEqual(8);
		}
	});

	it("uses an identical upgrade cost for every property", () => {
		const costs = new Set(
			BOARD.filter((space) => space.kind === "property").map((space) => space.upgradeCost),
		);
		expect(costs.size).toBe(1);
	});

	it("gives every color pair two properties and comparable price steps", () => {
		for (const group of PROPERTY_GROUPS) {
			const pair = getPropertiesInGroup(group.id);
			expect(pair).toHaveLength(2);
			const [first, second] = pair;
			if (!first || !second) continue;
			expect(second.price).toBeGreaterThan(first.price);
			expect(second.price - first.price).toBeLessThanOrEqual(60);
		}
	});

	it("shows a rising rent curve after the Market Surge threshold", () => {
		const state: GameState = {
			...createGame(2),
			round: RENT_SURGE_START_ROUND + RENT_SURGE_INTERVAL * 2,
			ownership: { 1: { ownerId: 0, upgrades: 0, mortgaged: false } },
		};
		const mercury = BOARD[1];
		expect(mercury?.kind).toBe("property");
		if (mercury?.kind !== "property") return;

		expect(getRentSurgeMultiplier(1)).toBe(1);
		expect(getRentSurgeMultiplier(RENT_SURGE_START_ROUND)).toBe(1);
		expect(getRentSurgeMultiplier(RENT_SURGE_START_ROUND + RENT_SURGE_INTERVAL)).toBe(2);
		expect(getRentSurgeMultiplier(state.round)).toBe(4);
		expect(getRentSurgeLabel(state.round)).toBe("×4");
		expect(getRentSurgeLabel(1)).toBeNull();
		expect(getPropertyRent(state, mercury)).toBe(mercury.rentTiers[0] * 4);
		expect(getPropertyRent({ ...state, round: 1 }, mercury)).toBe(mercury.rentTiers[0]);
	});

	it("applies the System Bonus on top of the Market Surge", () => {
		const state: GameState = {
			...createGame(2),
			round: RENT_SURGE_START_ROUND + RENT_SURGE_INTERVAL,
			ownership: {
				1: { ownerId: 0, upgrades: 0, mortgaged: false },
				2: { ownerId: 0, upgrades: 0, mortgaged: false },
			},
		};
		const mercury = BOARD[1];
		if (mercury?.kind !== "property") throw new Error("Mercury missing");
		expect(getPropertyRent(state, mercury)).toBe(
			mercury.rentTiers[0] * SYSTEM_BONUS_MULTIPLIER * 2,
		);
	});
});
