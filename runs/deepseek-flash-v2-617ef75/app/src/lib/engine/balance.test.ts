import { describe, expect, it } from "vitest";
import { dismissCard, hasEscapeThrusters, useEscapeThrusters } from "./cards";
import {
	buildUpgrade,
	buyProperty,
	declareBankruptcy,
	mortgageProperty,
	ownedAssets,
	passPurchase,
	passTakeover,
	payDebt,
	sellUpgrade,
	skipUpgrade,
} from "./economy";
import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from "./game";
import type { GameState } from "./types";

/**
 * Deterministic balance simulation for standard matches (all optional Speed
 * Modifiers OFF). Mirrors the exact public engine transition functions used by
 * the UI store: no hidden round cap, no injected victory shortcuts.
 */
function mulberry32(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a |= 0;
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function resolvePending(state: GameState): GameState {
	if (state.pendingCard) return dismissCard(state);
	const pending = state.pending;
	if (!pending) return state;

	if (pending.kind === "buy") {
		const actor = state.players[pending.playerId];
		return actor && actor.credits >= pending.price ? buyProperty(state) : passPurchase(state);
	}
	if (pending.kind === "upgrade") {
		const actor = state.players[pending.playerId];
		return actor && actor.credits >= pending.cost ? buildUpgrade(state) : skipUpgrade(state);
	}
	if (pending.kind === "takeover") return passTakeover(state);

	// Debt: liquidate upgrades, then mortgage cheapest assets, then bankruptcy.
	let next = state;
	let guard = 0;
	while (next.pending?.kind === "debt" && guard++ < 200) {
		const debt = next.pending;
		const debtor = next.players[debt.playerId];
		if (!debtor) break;
		if (debtor.credits >= debt.amount) return payDebt(next);

		const assets = ownedAssets(next, debt.playerId);
		const upgradable = assets.find((asset) => asset.sellRefund !== null);
		if (upgradable) {
			next = sellUpgrade(next, upgradable.spaceIndex);
			continue;
		}
		const mortgageable = assets
			.filter((asset) => asset.mortgageAdvance !== null)
			.sort((a, b) => (a.mortgageAdvance ?? 0) - (b.mortgageAdvance ?? 0))[0];
		if (mortgageable) {
			next = mortgageProperty(next, mortgageable.spaceIndex);
			continue;
		}
		return declareBankruptcy(next);
	}
	return next;
}

interface SimulationResult {
	state: GameState;
	steps: number;
	finished: boolean;
	reason: GameState["victoryReason"];
	round: number;
	alive: number;
	standardModifiers: boolean;
}

function simulateStandardMatch(playerCount: 2 | 4, seed: number): SimulationResult {
	const rng = mulberry32(seed);
	let state = createGame(playerCount, { rng });
	const standardModifiers =
		!state.modifiers.quickStart && !state.modifiers.turnLimit && !state.modifiers.hostileTakeover;
	const maxSteps = 20_000;
	let steps = 0;

	while (state.winnerId === null && steps < maxSteps) {
		steps += 1;
		state = resolvePending(state);
		if (state.winnerId !== null) break;
		if (state.pendingCard || state.pending) continue;

		const active = state.players[state.currentPlayerIndex];
		if (!active) throw new Error(`Missing active player at index ${state.currentPlayerIndex}`);
		if (state.turnPhase === "roll") {
			if (active.inBlackHole) {
				if (hasEscapeThrusters(active)) {
					state = useEscapeThrusters(state);
				} else if (active.credits >= 50) {
					state = payBlackHoleEscape(state);
				}
			}
			state = rollDiceAndMove(state, { rng });
		} else if (state.turnPhase === "end") {
			state = endTurn(state);
		} else {
			throw new Error(`Unexpected turn phase "${state.turnPhase}" with no pending prompt`);
		}
	}

	return {
		state,
		steps,
		finished: state.winnerId !== null,
		reason: state.victoryReason,
		round: state.round,
		alive: state.players.filter((player) => !player.bankrupt).length,
		standardModifiers,
	};
}

function summarizeLabel(playerCount: number, results: SimulationResult[]): string {
	const rounds = results.map((result) => result.round).sort((a, b) => a - b);
	const median = rounds[Math.floor(rounds.length / 2)] ?? 0;
	return `${playerCount}p: median ${median} rounds, max ${rounds.at(-1) ?? 0}`;
}

describe("standard match balance simulation", () => {
	const SEED_COUNT = 50;
	const seeds = (offset: number) => Array.from({ length: SEED_COUNT }, (_, i) => offset + i);

	it("finishes all 50 seeded 2-player standard matches by elimination", () => {
		const results = seeds(2_000).map((seed) => simulateStandardMatch(2, seed));
		const label = summarizeLabel(2, results);

		for (const result of results) {
			expect(result.standardModifiers, label).toBe(true);
			expect(result.finished, `${label} — hit step cap at ${result.steps}`).toBe(true);
			expect(result.reason, label).toBe("elimination");
			expect(result.state.winnerId, label).not.toBeNull();
			expect(result.alive, label).toBe(1);
			expect(result.steps, label).toBeLessThan(2_000);
			expect(result.round, label).toBeGreaterThan(0);
			expect(result.round, label).toBeLessThan(300);
			expect(result.state.pending, label).toBeNull();
			expect(result.state.pendingCard, label).toBeNull();
		}
	});

	it("finishes all 50 seeded 4-player standard matches by elimination", () => {
		const results = seeds(4_000).map((seed) => simulateStandardMatch(4, seed));
		const label = summarizeLabel(4, results);

		for (const result of results) {
			expect(result.standardModifiers, label).toBe(true);
			expect(result.finished, `${label} — hit step cap at ${result.steps}`).toBe(true);
			expect(result.reason, label).toBe("elimination");
			expect(result.state.winnerId, label).not.toBeNull();
			expect(result.alive, label).toBe(1);
			expect(result.steps, label).toBeLessThan(2_000);
			expect(result.round, label).toBeGreaterThan(0);
			expect(result.round, label).toBeLessThan(300);
			expect(result.state.pending, label).toBeNull();
			expect(result.state.pendingCard, label).toBeNull();
		}
	});

	it("is deterministic for a repeated seed", () => {
		for (const [playerCount, seed] of [
			[2, 2_017],
			[4, 4_017],
		] as const) {
			const first = simulateStandardMatch(playerCount, seed);
			const second = simulateStandardMatch(playerCount, seed);
			expect({
				steps: second.steps,
				round: second.round,
				winnerId: second.state.winnerId,
				reason: second.reason,
				players: second.state.players,
				holdings: second.state.holdings,
				roundState: second.state.round,
			}).toEqual({
				steps: first.steps,
				round: first.round,
				winnerId: first.state.winnerId,
				reason: first.reason,
				players: first.state.players,
				holdings: first.state.holdings,
				roundState: first.state.round,
			});
		}
	});
});
