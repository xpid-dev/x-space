/**
 * Balance simulation — deterministic, headless matches.
 *
 * Drives full matches with a seeded RNG (mulberry32) and a fixed greedy
 * strategy to verify:
 *  - no crashes and no infinite loops (matches reach a result), and
 *  - balanced game length: the default match (Turn Limit ON) finishes within
 *    20 rounds — fast enough for a 10–20 minute human session.
 *
 * The engine is never touched by timing deco; everything is pure logic.
 */
import { describe, expect, it } from "vitest";
import { getSpace } from "./board";
import { getCardDef } from "./cards";
import {
	buildCost,
	buildUpgrade,
	buyProperty,
	continueCard,
	createGame,
	declareBankruptcy,
	endTurn,
	getMatchResult,
	isBuildable,
	keepCard,
	mortgageProperty,
	passHostileTakeover,
	passOnProperty,
	rollDiceAndMove,
	sellAllUpgrades,
	skipUpgrade,
	TURN_LIMIT_ROUNDS,
	takeoverHostileSpace,
} from "./game";
import type { GameState, PlayerCount, Rng, SpeedModifiers } from "./types";
import { isGalaxy, isProperty } from "./types";

/* ------------------------------------------------------------------ */
/* Deterministic RNG                                                    */
/* ------------------------------------------------------------------ */

function mulberry32(seed: number): Rng {
	let a = seed >>> 0;
	return () => {
		a |= 0;
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/* ------------------------------------------------------------------ */
/* Greedy play strategy                                                 */
/* ------------------------------------------------------------------ */

/**
 * One greedy, deterministic strategy: buy affordable spaces, build affordable
 * upgrades, keep keepable cards, and resolve liquidation by selling upgrades
 * or mortgaging before bankrupting. No real-time dependence.
 */
function resolvePending(state: GameState): GameState {
	const pending = state.pendingInteraction;
	if (!pending) return state;
	const active = state.players[state.currentPlayerIndex];
	if (!active) return state;

	switch (pending.kind) {
		case "buy": {
			const space = getSpace(pending.spaceIndex);
			if (space && (isProperty(space) || isGalaxy(space)) && space.price <= active.credits) {
				const next = buyProperty(state);
				if (next !== state) return next;
			}
			return passOnProperty(state);
		}
		case "upgrade": {
			const space = getSpace(pending.spaceIndex);
			if (space && isProperty(space)) {
				const own = state.properties[pending.spaceIndex];
				if (own && isBuildable(state, space, own)) {
					const cost = buildCost(state, space, own);
					if (cost !== null && active.credits >= cost) {
						const next = buildUpgrade(state);
						if (next !== state) return next;
					}
				}
			}
			return skipUpgrade(state);
		}
		case "hostile-takeover": {
			if (active.credits >= pending.amount) {
				const next = takeoverHostileSpace(state);
				if (next !== state) return next;
			}
			return passHostileTakeover(state);
		}
		case "card": {
			const def = getCardDef(pending.cardId);
			if (def.keepable) {
				const next = keepCard(state);
				if (next !== state) return next;
			}
			return continueCard(state);
		}
		case "liquidate": {
			let working = state;
			const afterSell = sellAllUpgrades(working);
			if (afterSell !== working && !afterSell.pendingInteraction) return afterSell;
			working = afterSell;
			const owned = Object.entries(working.properties)
				.filter(([, own]) => own.ownerId === active.id && !own.mortgaged)
				.map(([k]) => Number(k));
			for (const spaceIndex of owned) {
				if (working.pendingInteraction?.kind !== "liquidate") return working;
				const mid = mortgageProperty(working, spaceIndex);
				if (mid === working) continue;
				working = mid;
				if (!working.pendingInteraction) return working;
			}
			// Last resort: declare bankruptcy.
			return declareBankruptcy(working);
		}
	}
}

/* ------------------------------------------------------------------ */
/* Match driver                                                         */
/* ------------------------------------------------------------------ */

interface SimulationOutcome {
	playerCount: PlayerCount;
	seed: number;
	turns: number;
	kind: "last-standing" | "net-worth" | null;
	winnerId: number | null;
	totalRounds: number;
}

function runMatch(
	playerCount: PlayerCount,
	seed: number,
	speedModifiers?: Partial<SpeedModifiers>,
	maxIterations = 5000,
): SimulationOutcome {
	const rng = mulberry32(seed);
	let state = createGame(playerCount, { rng, speedModifiers });
	let iterations = 0;

	while (!getMatchResult(state) && iterations < maxIterations) {
		iterations++;
		state = rollDiceAndMove(state, rng);
		let safety = 0;
		while (state.pendingInteraction && safety++ < 12) {
			const next = resolvePending(state);
			if (next === state) {
				throw new Error(
					`pending interaction never resolved: ${JSON.stringify(state.pendingInteraction)}`,
				);
			}
			state = next;
		}
		if (state.pendingInteraction) {
			throw new Error(`stuck on pending interaction: ${JSON.stringify(state.pendingInteraction)}`);
		}
		if (!getMatchResult(state)) {
			const nextTurn = endTurn(state);
			if (nextTurn === state) {
				break; // no players can advance — stop the loop rather than hang
			}
			state = nextTurn;
		}
	}

	const result = getMatchResult(state);
	return {
		playerCount,
		seed,
		turns: state.turn,
		kind: result?.kind ?? null,
		winnerId: result?.winner.id ?? null,
		totalRounds: Math.floor((state.turn - 1) / playerCount) + 1,
	};
}

/* ------------------------------------------------------------------ */
/* Seeded suites                                                        */
/* ------------------------------------------------------------------ */

const TWO_PLAYER_SEEDS = Array.from({ length: 30 }, (_, i) => 1000 + i * 37);
const FOUR_PLAYER_SEEDS = Array.from({ length: 30 }, (_, i) => 5000 + i * 53);

describe("balance simulation", () => {
	it("runs 30 seeded 2-player matches with the default (fast-paced) rules", () => {
		const outcomes = TWO_PLAYER_SEEDS.map((seed) => runMatch(2, seed));

		for (const outcome of outcomes) {
			expect(outcome.winnerId, `seed ${outcome.seed} should produce a winner`).not.toBeNull();
			expect(outcome.kind).toMatch(/^(last-standing|net-worth)$/);
			// 20 rounds × 2 players + 1 → the match must end inside the cap.
			expect(outcome.turns).toBeLessThanOrEqual(TURN_LIMIT_ROUNDS * 2 + 1);
		}

		const avg = outcomes.reduce((sum, o) => sum + o.turns, 0) / outcomes.length;
		// Fast match: average stays inside the Turn Limit cap.
		expect(avg).toBeLessThanOrEqual((TURN_LIMIT_ROUNDS * 2 + 1) * 1.05);
	});

	it("runs 30 seeded 4-player matches with the default (fast-paced) rules", () => {
		const outcomes = FOUR_PLAYER_SEEDS.map((seed) => runMatch(4, seed));

		for (const outcome of outcomes) {
			expect(outcome.winnerId, `seed ${outcome.seed} should produce a winner`).not.toBeNull();
			expect(outcome.kind).toMatch(/^(last-standing|net-worth)$/);
			// 20 rounds × 4 players + 1 → the match must end inside the cap.
			expect(outcome.turns).toBeLessThanOrEqual(TURN_LIMIT_ROUNDS * 4 + 1);
		}

		const avg = outcomes.reduce((sum, o) => sum + o.turns, 0) / outcomes.length;
		expect(avg).toBeLessThanOrEqual((TURN_LIMIT_ROUNDS * 4 + 1) * 1.05);
	});

	it("matches never crash or exceed the iteration cap", () => {
		// Every seed must produce a result within the cap — the run itself
		// throwing would fail the test.
		for (const seed of [...TWO_PLAYER_SEEDS, ...FOUR_PLAYER_SEEDS]) {
			const outcome = runMatch(seed % 2 === 0 ? 2 : 4, seed);
			expect(outcome.winnerId).not.toBeNull();
		}
	});

	it("bankruptcy remains reachable — the elimination path is exercised", () => {
		// At least one 2-player match must end with last-standing elimination
		// rather than the Turn Limit (quick sanity check of the elimination path).
		const elimination = TWO_PLAYER_SEEDS.map((seed) =>
			runMatch(2, seed, { turnLimit: false }),
		).filter((o) => o.kind === "last-standing");
		expect(elimination.length).toBeGreaterThan(0);
	});
});
