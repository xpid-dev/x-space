import { describe, expect, it } from "vitest";
import {
	acceptTakeover,
	buildUpgrade,
	buyProperty,
	declareBankruptcy,
	mortgageProperty,
	passProperty,
	sellUpgrade,
	settleDebt,
} from "./actions";
import { getSpace } from "./board";
import { applyCardEffect, createGame, endTurn } from "./game";
import { resolveLanding, resolveRoll } from "./turn";
import { BOARD_SIZE, type GameState, type LandingPrompt, type PlayerCount } from "./types";

/**
 * Milestone 4 balance simulation — deterministic, headless, seeded matches.
 *
 * The bot drives the *real* engine turn path (`resolveRoll` / `resolveLanding`
 * from `turn.ts`, the same helpers the reactive store uses), so this suite
 * validates the game players actually play, not a re-implementation of it.
 *
 * Bot policy (standard matches — every optional Speed Modifier OFF):
 *  - buy whenever affordable, otherwise pass;
 *  - build the next upgrade tier whenever affordable;
 *  - on debt: sell top upgrade tiers, then mortgage, until the debt is payable
 *    or nothing is left — then settle or declare bankruptcy;
 *  - accept a Hostile Takeover when offered (unreachable with modifiers off).
 *
 * Acceptance: every match finishes by elimination with zero crashes, no
 * infinite loops, and no hidden round caps — the only end condition is
 * bankruptcy (Turn Limit is off, and `endTurn` never ends a standard match).
 */

/** mulberry32 — a tiny, fast, seedable PRNG for deterministic matches. */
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

/** Prints balance stats under vitest (node `process` is not in the DOM lib). */
function logStats(line: string): void {
	const globals = globalThis as { process?: { stdout?: { write(chunk: string): void } } };
	globals.process?.stdout?.write(`${line}\n`);
}

/** Generous stall ceiling: far above any healthy match, far below "infinite". */
const MAX_ROLLS = 5000;

interface MatchResult {
	readonly playerCount: PlayerCount;
	readonly seed: number;
	readonly rolls: number;
	readonly rounds: number;
	readonly winnerId: number | null;
	readonly victoryBy: string | null;
	readonly solvent: number;
}

/** Engine invariants that must hold at every point of a healthy match. */
function checkInvariants(state: GameState, seed: number, rolls: number): void {
	const ctx = `seed ${seed}, roll ${rolls}`;
	for (const player of state.players) {
		if (!Number.isFinite(player.credits) || player.credits < 0) {
			throw new Error(`${ctx}: ${player.name} has invalid credits ${player.credits}`);
		}
		if (
			!Number.isInteger(player.position) ||
			player.position < 0 ||
			player.position >= BOARD_SIZE
		) {
			throw new Error(`${ctx}: ${player.name} has invalid position ${player.position}`);
		}
	}
	for (const key of Object.keys(state.ownership)) {
		const index = Number(key);
		if (!Number.isInteger(index) || index < 0 || index >= BOARD_SIZE) {
			throw new Error(`${ctx}: ownership key ${key} is off the ring`);
		}
	}
	if (state.debt !== null && state.debt.amount <= 0) {
		throw new Error(`${ctx}: non-positive debt ${state.debt.amount}`);
	}
	if (state.phase === "playing") {
		const solvent = state.players.filter((p) => !p.bankrupt).length;
		if (solvent < 2) throw new Error(`${ctx}: playing match with ${solvent} solvent players`);
	}
}

/**
 * Liquidation bot: sell upgrade tiers, then mortgage, until the debt is
 * payable — then settle. With nothing left to raise, declare bankruptcy.
 * Every sell/mortgage strictly reduces liquidation options, so this terminates.
 */
function liquidate(state: GameState): GameState {
	let settled = state;
	for (let guard = 0; settled.debt !== null && guard < 500; guard++) {
		const player = settled.players[settled.currentPlayerIndex];
		if (player === undefined) return settled;
		if (player.credits >= settled.debt.amount) {
			const result = settleDebt(settled);
			if (result.events.length === 0) return declareBankruptcy(settled).state;
			settled = result.state;
			continue;
		}
		const owned = Object.entries(settled.ownership).filter(
			([, record]) => record.ownerId === player.id,
		);
		const sellable = owned.find(([, record]) => record.upgrades !== 0 && !record.mortgaged);
		const mortgageable = owned.find(([, record]) => record.upgrades === 0 && !record.mortgaged);
		if (sellable !== undefined) {
			const result = sellUpgrade(settled, Number(sellable[0]));
			if (result.events.length === 0) return declareBankruptcy(settled).state;
			settled = result.state;
		} else if (mortgageable !== undefined) {
			const result = mortgageProperty(settled, Number(mortgageable[0]));
			if (result.events.length === 0) return declareBankruptcy(settled).state;
			settled = result.state;
		} else {
			return declareBankruptcy(settled).state; // nothing left to raise
		}
	}
	return settled.debt === null ? settled : declareBankruptcy(settled).state;
}

/** Resolves one pending landing prompt; returns the settled state + next prompt. */
function resolvePrompt(
	state: GameState,
	prompt: LandingPrompt,
): { state: GameState; prompt: LandingPrompt | null } {
	switch (prompt.kind) {
		case "card": {
			const effect = applyCardEffect(state, prompt.cardId);
			const moved = effect.state;
			if (moved.phase !== "playing" || moved.debt !== null) return { state: moved, prompt: null };
			const landing = resolveLanding(moved);
			return { state: landing.state, prompt: landing.prompt };
		}
		case "buy": {
			const space = getSpace(prompt.spaceIndex);
			const price = space.kind === "property" || space.kind === "galaxy" ? space.price : 0;
			const player = state.players[state.currentPlayerIndex];
			if (player !== undefined && player.credits >= price) {
				const bought = buyProperty(state);
				return { state: bought.events.length > 0 ? bought.state : state, prompt: null };
			}
			return { state: passProperty(state).state, prompt: null };
		}
		case "upgrade": {
			const built = buildUpgrade(state);
			return { state: built.events.length > 0 ? built.state : state, prompt: null };
		}
		case "takeover": {
			const taken = acceptTakeover(state);
			return { state: taken.events.length > 0 ? taken.state : state, prompt: null };
		}
	}
}

/** Plays one seeded standard match to elimination. Throws on stall/corruption. */
function playMatch(playerCount: PlayerCount, seed: number): MatchResult {
	const rng = mulberry32(seed);
	let state = createGame(playerCount, { dealRng: rng }); // modifiers all OFF
	let prompt: LandingPrompt | null = null;
	let rolls = 0;

	while (state.phase === "playing") {
		rolls += 1;
		if (rolls > MAX_ROLLS) {
			throw new Error(`seed ${seed} (${playerCount}P): match stalled past ${MAX_ROLLS} rolls`);
		}
		checkInvariants(state, seed, rolls);

		// 1. Debt owns the turn: liquidate, settle, or go bankrupt.
		if (state.debt !== null) {
			state = liquidate(state);
			const player = state.players[state.currentPlayerIndex];
			if (state.phase === "playing" && player !== undefined && player.bankrupt) {
				state = endTurn(state).state;
			}
			continue;
		}

		// 2. Resolve the pending landing prompt (card effects re-derive landings).
		if (prompt !== null) {
			const resolved = resolvePrompt(state, prompt);
			state = resolved.state;
			prompt = resolved.prompt;
			continue;
		}

		// 3. Roll — the exact sequence the store drives (takeover → rent → draw).
		if (state.dice === null) {
			const rolled = resolveRoll(state, { dice: rng, deal: rng });
			state = rolled.state;
			prompt = rolled.prompt;
			continue;
		}

		// 4. Nothing pending: pass the turn.
		state = endTurn(state).state;
	}

	const solvent = state.players.filter((p) => !p.bankrupt);
	return {
		playerCount,
		seed,
		rolls,
		rounds: state.round,
		winnerId: state.winnerId,
		victoryBy: state.victoryBy,
		solvent: solvent.length,
	};
}

function runBatch(playerCount: PlayerCount, seeds: readonly number[]): MatchResult[] {
	return seeds.map((seed) => playMatch(playerCount, seed));
}

function summarize(results: readonly MatchResult[]): {
	median: number;
	p90: number;
	max: number;
	meanRounds: number;
} {
	const rolls = results.map((r) => r.rolls).sort((a, b) => a - b);
	const median = rolls[Math.floor(rolls.length / 2)] ?? 0;
	const p90 = rolls[Math.min(rolls.length - 1, Math.floor(rolls.length * 0.9))] ?? 0;
	const max = rolls[rolls.length - 1] ?? 0;
	const meanRounds = results.reduce((sum, r) => sum + r.rounds, 0) / results.length;
	return { median, p90, max, meanRounds };
}

const SEEDS_2P = Array.from({ length: 50 }, (_, i) => 1000 + i * 7919);
const SEEDS_4P = Array.from({ length: 50 }, (_, i) => 5000 + i * 104729);

describe("balance simulation — standard matches (all Speed Modifiers OFF)", () => {
	it("50 seeded 2-player matches finish by elimination without crashes or stalls", () => {
		const results = runBatch(2, SEEDS_2P);
		for (const result of results) {
			expect(result.victoryBy, `seed ${result.seed}`).toBe("elimination");
			expect(result.winnerId).not.toBeNull();
			expect(result.solvent).toBe(1);
			expect(result.rolls).toBeLessThanOrEqual(MAX_ROLLS);
		}
		const stats = summarize(results);
		logStats(
			`2P balance: ${JSON.stringify(stats)} rolls; meanRounds=${stats.meanRounds.toFixed(1)}`,
		);
		// A 10–20 minute human 2-player match is roughly 40–120 turns (~20–30s
		// per hotseat turn); the ceilings keep the curve honest without a
		// hidden round cap — elimination is the only end condition. Sector
		// Pressure (economy.ts) is what brings stalled matches into this band.
		expect(stats.p90).toBeLessThanOrEqual(300);
		expect(stats.median).toBeLessThanOrEqual(200);
	}, 20000);

	it("50 seeded 4-player matches finish by elimination without crashes or stalls", () => {
		const results = runBatch(4, SEEDS_4P);
		for (const result of results) {
			expect(result.victoryBy, `seed ${result.seed}`).toBe("elimination");
			expect(result.winnerId).not.toBeNull();
			expect(result.solvent).toBe(1);
			expect(result.rolls).toBeLessThanOrEqual(MAX_ROLLS);
		}
		const stats = summarize(results);
		logStats(
			`4P balance: ${JSON.stringify(stats)} rolls; meanRounds=${stats.meanRounds.toFixed(1)}`,
		);
		expect(stats.p90).toBeLessThanOrEqual(600);
		expect(stats.median).toBeLessThanOrEqual(400);
	}, 20000);

	it("every match is deterministic under its seed (same seed → same match)", () => {
		const first = playMatch(2, 424242);
		const second = playMatch(2, 424242);
		expect(second.rolls).toBe(first.rolls);
		expect(second.winnerId).toBe(first.winnerId);
		expect(second.rounds).toBe(first.rounds);
	});
});
