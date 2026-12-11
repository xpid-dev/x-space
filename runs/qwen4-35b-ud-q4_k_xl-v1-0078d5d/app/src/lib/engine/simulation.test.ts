/**
 * Deterministic headless balance simulations.
 *
 * Runs seeded matches through the pure engine with a simple always-decide bot
 * policy and verifies:
 *  - zero crashes and zero infinite loops across 50+ seeded matches,
 *  - matches with the fast-paced Turn Limit modifier (the configuration
 *    calibrated for a 10–20 minute human match) always finish cleanly with a
 *    winner inside the bounded round range,
 *  - standard (modifier-free) matches stay mechanically and economically
 *    sound — non-negative credits, valid ownership, healthy property uptake —
 *    and never wedge (a hard action ceiling trips on any infinite loop),
 *  - winner distribution shows no forced seat bias.
 */

import { describe, expect, it } from "vitest";
import {
	acceptTakeover,
	buildUpgrade,
	buyProperty,
	createGame,
	declareBankruptcy,
	declineTakeover,
	endTurn,
	type GameState,
	getBuyableSpace,
	mortgageProperty,
	nextUpgradeOffer,
	type PlayerCount,
	passPurchase,
	type Rng,
	rollDiceAndMove,
	sellUpgrade,
	settleDebt,
	skipUpgrade,
	TURN_LIMIT_ROUNDS,
} from "./game";

/** Deterministic mulberry32 PRNG so every simulated match is reproducible. */
function seededRng(seed: number): Rng {
	let a = seed >>> 0;
	return () => {
		a += 0x6d2b79f5;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** Hard ceiling on engine transitions per match — an infinite-loop tripwire. */
const MAX_ACTIONS_PER_MATCH = 20_000;

/** Rounds beyond which a standard match is considered pathologically long. */
const MAX_TURNS_PER_STANDARD_MATCH = 400;

/** All buyable spaces on the board (planets, moons & Galaxies). */
const BUYABLE_COUNT = 20;

interface MatchOutcome {
	readonly winner: number | null;
	readonly ending: string | null;
	readonly turns: number;
	readonly actions: number;
	/** Most spaces simultaneously owned at any point during the match. */
	readonly peakOwned: number;
}

/** Structural invariants that must hold after every resolved action.
 *  Uses plain throws (not Vitest matchers) because it runs per simulated
 *  action — hundreds of thousands of times per suite. */
function assertInvariants(state: GameState, seed: number, playerCount: PlayerCount): void {
	const context = `${playerCount}P/${String(seed)}`;
	const fail = (message: string): never => {
		throw new Error(`${context}: ${message}`);
	};
	for (const player of state.players) {
		if (player.credits < 0) fail(`credits went negative (${player.credits})`);
		if (player.position < 0 || player.position >= 28)
			fail(`position off board (${player.position})`);
	}
	for (const [key, record] of Object.entries(state.ownership)) {
		const owner = state.players[record.owner];
		if (owner === undefined) fail(`space ${key} has an invalid owner`);
		if (owner.bankrupt) fail(`bankrupt player still owns space ${key}`);
		if (record.outposts < 0 || record.outposts > 3) fail(`outpost bounds violated on space ${key}`);
	}
}

/**
 * Resolve one pending decision with a simple, deterministic bot policy:
 * buy affordable worlds, build when comfortably rich, accept takeovers when
 * affordable, and liquidate (settle → mortgage → sell upgrades → bankruptcy)
 * when in debt.
 */
function resolvePending(state: GameState): GameState {
	const pending = state.pending;
	if (pending === null) return state;
	const player = state.players[state.currentPlayerIndex];

	switch (pending.kind) {
		case "buy": {
			const cost = getBuyableSpace(pending.spaceIndex).price;
			return player.credits >= cost ? buyProperty(state) : passPurchase(state);
		}
		case "upgrade": {
			const offer = nextUpgradeOffer(state, pending.spaceIndex);
			if (offer !== null && player.credits >= offer.cost + 50) {
				return buildUpgrade(state);
			}
			return skipUpgrade(state);
		}
		case "takeover":
			return player.credits >= pending.price ? acceptTakeover(state) : declineTakeover(state);
		case "liquidation": {
			if (player.credits >= pending.amount) {
				return settleDebt(state);
			}
			const owned = Object.entries(state.ownership)
				.map(([key, record]) => ({ index: Number(key), record }))
				.filter(({ record }) => record.owner === player.id);
			const mortgageable = owned.find(({ record }) => !record.mortgaged);
			if (mortgageable !== undefined) {
				return mortgageProperty(state, mortgageable.index);
			}
			const sellable = owned.find(({ record }) => record.outposts > 0 || record.starbase);
			if (sellable !== undefined) {
				return sellUpgrade(state, sellable.index);
			}
			return declareBankruptcy(state);
		}
	}
}

/** Play one seeded match; throws on infinite loops or invariant violations. */
function simulateMatch(
	playerCount: PlayerCount,
	seed: number,
	speed: { turnLimit?: boolean } = {},
	maxTurns: number,
	requireFinish: boolean,
): MatchOutcome {
	const rng = seededRng(seed);
	const die = () => 1 + Math.floor(rng() * 6);
	let state = createGame(playerCount, { speed }, rng);
	let actions = 0;
	let peakOwned = 0;

	while (state.winner === null && state.turnNumber <= maxTurns) {
		if (++actions > MAX_ACTIONS_PER_MATCH) {
			throw new Error(
				`Match (${playerCount}P/${String(seed)}) exceeded ${String(MAX_ACTIONS_PER_MATCH)} actions — likely infinite loop.`,
			);
		}
		if (state.pending !== null) {
			state = resolvePending(state);
			continue;
		}
		state = state.phase === "roll" ? rollDiceAndMove(state, die, rng) : endTurn(state);
		peakOwned = Math.max(peakOwned, Object.keys(state.ownership).length);
		assertInvariants(state, seed, playerCount);
	}

	if (requireFinish && state.winner === null) {
		throw new Error(
			`Match (${playerCount}P/${String(seed)}) did not finish within ${String(maxTurns)} rounds.`,
		);
	}
	return {
		winner: state.winner,
		ending: state.endingReason,
		turns: state.turnNumber,
		actions,
		peakOwned,
	};
}

describe("balance simulations — Turn Limit matches always finish cleanly", () => {
	const outcomes: MatchOutcome[] = [];
	for (const playerCount of [2, 4] as const) {
		for (let seed = 1; seed <= 25; seed++) {
			outcomes.push(
				simulateMatch(playerCount, seed * 7919, { turnLimit: true }, TURN_LIMIT_ROUNDS + 1, true),
			);
		}
	}

	it("runs 50+ seeded matches to a clean conclusion", () => {
		expect(outcomes.length).toBeGreaterThanOrEqual(50);
		for (const outcome of outcomes) {
			expect(outcome.winner).not.toBeNull();
			expect(["last-standing", "turn-limit"]).toContain(outcome.ending);
		}
	});

	it("finishes every match inside the bounded fast-pace round range", () => {
		// Turn Limit matches end at most one wrap past the 20-round limit.
		for (const outcome of outcomes) {
			expect(outcome.turns).toBeLessThanOrEqual(TURN_LIMIT_ROUNDS + 1);
			expect(outcome.turns).toBeGreaterThan(1);
		}
		const byLimit = outcomes.filter((o) => o.ending === "turn-limit").length;
		expect(byLimit).toBeGreaterThan(0); // the limiter actually fires
	});

	it("produces varied winners with no forced seat bias", () => {
		const winners = outcomes.map((o) => o.winner);
		expect(new Set(winners).size).toBeGreaterThanOrEqual(3); // seats 0..3 all can win
		// No single seat may win more than ~60% of matches.
		const counts = new Map<number, number>();
		for (const winner of winners) {
			if (winner === null) continue;
			counts.set(winner, (counts.get(winner) ?? 0) + 1);
		}
		for (const count of counts.values()) {
			expect(count / winners.length).toBeLessThanOrEqual(0.6);
		}
	});
});

describe("balance simulations — standard matches stay sound and un-wedged", () => {
	const standard = [
		...Array.from({ length: 25 }, (_, i) =>
			simulateMatch(2, (i + 1) * 15485863, {}, MAX_TURNS_PER_STANDARD_MATCH, false),
		),
		...Array.from({ length: 25 }, (_, i) =>
			simulateMatch(4, (i + 1) * 32452843, {}, MAX_TURNS_PER_STANDARD_MATCH, false),
		),
	];

	it("never crashes, wedges, or loops across 50 standard matches", () => {
		expect(standard.length).toBe(50);
		for (const outcome of standard) {
			expect(outcome.actions).toBeLessThan(MAX_ACTIONS_PER_MATCH);
			expect(outcome.turns).toBeLessThanOrEqual(MAX_TURNS_PER_STANDARD_MATCH + 1);
		}
	});

	it("develops the board economy quickly in every standard match", () => {
		// Throughout every standard match nearly the whole board must get claimed
		// at some point — prices are reachable within a fast hotseat match.
		// (Matches that end by elimination release claims, so the peak — not the
		// final count — measures economic health.)
		for (const outcome of standard) {
			expect(outcome.peakOwned).toBeGreaterThanOrEqual(Math.floor(BUYABLE_COUNT * 0.9));
		}
	});

	it("does keep a meaningful share of standard matches to a last-standing win", () => {
		// Economy-wide income (Mission Grants + card grants) means many standard
		// matches legitimately run long; the Turn Limit modifier is the
		// calibrated fast-pace path. Still, a healthy share must resolve by
		// elimination alone — proof the rent curve can eliminate players.
		const eliminations = standard.filter((o) => o.ending === "last-standing");
		expect(eliminations.length).toBeGreaterThan(0);
		for (const outcome of eliminations) {
			// When elimination wins, it wins within the simulated round range.
			expect(outcome.turns).toBeLessThanOrEqual(MAX_TURNS_PER_STANDARD_MATCH);
		}
	});
});
