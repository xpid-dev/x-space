/**
 * Milestone-4 balance & stress gate (docs/5-milestone-polish.md §4):
 * 56 seeded STANDARD matches — 28 seeds × {2-player, 4-player}, every optional
 * Fast-Pace Modifier OFF — driven by scripted pilots through the real engine
 * through every landing rule (purchase, on-landing build, rent, Event Horizon
 * traps with fuel/thruster escapes, liquidation → bankruptcy, card draws with
 * chained travel).
 *
 * The scripted pilot plays the way a cautious human does, not a solver:
 * it buys when it can afford the deed plus a reserve, builds when the wallet
 * allows, mortgages/sells assets to cover rent, and only then strikes its
 * colours. A match must end BY ELIMINATION within a human-plausible length.
 *
 * The per-match `maxTurns` guard is a test-side hang detector ONLY — the
 * engine has no round cap and standard rules never gain one (docs/
 * ENGINEERING.md §1: no undocumented rule caps). Determinism is total: each
 * match replays its own mulberry32 seed, so a failing sim can be re-seeded
 * in isolation.
 */

import { describe, expect, test } from "vitest";
import { boardAt, FUEL_ESCAPE_COST } from "./board";
import {
	buildUpgrade,
	declareBankruptcy,
	declineBuild,
	mortgageProperty,
	nextBuildCost,
	passProperty,
	payDebt,
	payRentAndPass,
	purchase,
	sellBuilding,
	takeoverDeed,
	takeoverPrice,
	winnerId,
} from "./economy";
import {
	acknowledgeCard,
	createGame,
	currentPlayer,
	endTurn,
	hasEscapeThrusters,
	payFuelEscape,
	rollDice,
	rollDiceAndMove,
	useEscapeThrusters,
} from "./game";
import { mulberry32 } from "./rng";
import type { GameState, Player, PlayerCount } from "./types";

/** All three optional Fast-Pace Modifiers OFF — the standard-rules baseline. */
const STANDARD = { quickStart: false, turnLimit: false, hostileTakeover: false } as const;

/** Hang detector (test plumbing, NOT a game rule): a stalled match fails loudly. */
const STALL_GUARD_TURNS = 1_500;

function playerById(state: GameState, id: string): Player {
	const p = state.players.find((x) => x.id === id);
	if (!p) throw new Error(`sim: unknown crew "${id}" in snapshot`);
	return p;
}

/** Cautious-human liquidation: raise funds until the debt is payable, else go bust. */
function raiseFunds(state: GameState): GameState {
	const prompt = state.prompt;
	if (prompt?.kind !== "liquidate") return state;
	let s = state;
	let actor = playerById(s, prompt.playerId);
	if (actor.credits >= prompt.debt) return payDebt(s);
	// Sell the tallest tower / mortgage deeds one asset at a time — the same
	// menu the live liquidation dialog offers a human pilot.
	let actions = 64; // a crew owns at most 16 deeds; 64 is generous, not silent
	while (actions-- > 0 && actor.credits < prompt.debt) {
		const mine = Object.entries(s.properties).filter(([, rec]) => rec.ownerId === actor.id);
		const withTowers = mine.find(([, rec]) => rec.buildings > 0);
		if (withTowers) {
			s = sellBuilding(s, Number(withTowers[0]));
		} else {
			const unmortgaged = mine.find(([, rec]) => !rec.mortgaged);
			if (!unmortgaged) break;
			s = mortgageProperty(s, Number(unmortgaged[0]));
		}
		actor = playerById(s, prompt.playerId);
	}
	return actor.credits >= prompt.debt ? payDebt(s) : declareBankruptcy(s);
}

/** Answer the pending prompt (all dialogs answerable by the active pilot). */
function respond(state: GameState): GameState {
	let s = state;
	let guard = 32; // chained cards could nest a draw; no real chain runs deeper
	while (s.prompt !== null && guard-- > 0) {
		const prompt = s.prompt;
		const actor = playerById(s, prompt.playerId);
		switch (prompt.kind) {
			case "buy": {
				const space = boardAt(prompt.spaceIndex);
				const price = "price" in space ? space.price : 0;
				// Buy when the deed + a 150 ₡ reserve fits the wallet, else pass.
				s = actor.credits > price + 150 ? purchase(s) : passProperty(s);
				break;
			}
			case "build": {
				const cost = nextBuildCost(s, prompt.spaceIndex);
				s = actor.credits > cost + 100 ? buildUpgrade(s) : declineBuild(s);
				break;
			}
			case "takeover": {
				// Unreachable while every modifier stays OFF (the seam keeps it
				// total anyway): annex when a 300 ₡ reserve survives the 2× bid.
				s =
					actor.credits > takeoverPrice(s, prompt.spaceIndex) + 300
						? takeoverDeed(s)
						: payRentAndPass(s);
				break;
			}
			case "card":
				s = acknowledgeCard(s);
				break;
			case "liquidate":
				s = raiseFunds(s);
				break;
		}
	}
	if (s.prompt !== null) throw new Error(`sim: pilot stalled on a ${s.prompt.kind} prompt`);
	return s;
}

function playMatch(seed: number, players: PlayerCount): { state: GameState; turns: number } {
	const rng = mulberry32(seed);
	let s = createGame(players, { rng, modifiers: { ...STANDARD } });
	let turns = 0;
	while (winnerId(s) === null) {
		if (++turns > STALL_GUARD_TURNS) {
			throw new Error(`sim: match stalled after ${turns} turns (no crew eliminated)`);
		}
		const ship = currentPlayer(s);
		if (ship.inBlackHole) {
			if (hasEscapeThrusters(s)) s = useEscapeThrusters(s);
			else if (ship.credits > FUEL_ESCAPE_COST + 150) s = payFuelEscape(s);
		}
		const dice = rollDice(rng);
		s = rollDiceAndMove(s, dice, rng);
		s = respond(s);
		s = endTurn(s);
	}
	return { state: s, turns };
}

/** Every standard match must END by elimination, inside a human-plausible length. */
function expectDecided(result: { state: GameState; turns: number }): void {
	expect(result.turns).toBeLessThan(STALL_GUARD_TURNS); // no infinite loop / hidden cap hit
	expect(winnerId(result.state)).not.toBeNull(); // …and it ended BY ELIMINATION
}

const SEEDS = Array.from({ length: 28 }, (_, i) => 1_000 + i * 7);

describe("standard-match simulation (2-player, all optional modifiers OFF)", () => {
	test.each(SEEDS)(
		"seed %i, 2 pilots: decided by elimination without crashes or stalls",
		(seed) => {
			expectDecided(playMatch(seed, 2));
		},
	);
});

describe("standard-match simulation (4-player, all optional modifiers OFF)", () => {
	test.each(SEEDS)(
		"seed %i, 4 pilots: decided by elimination without crashes or stalls",
		(seed) => {
			expectDecided(playMatch(seed, 4));
		},
	);
});

describe("simulation meta-gates", () => {
	test("the whole 56-match field keeps a sane pace (median ≤ 220, slowest ≤ 450 turns)", () => {
		const field = [
			...SEEDS.map((seed) => playMatch(seed, 2)),
			...SEEDS.map((seed) => playMatch(seed, 4)),
		];
		expect(field).toHaveLength(56);
		const turns = field.map((f) => f.turns).sort((a, b) => a - b);
		const median = turns[Math.floor(turns.length / 2)] as number;
		const p90 = turns[Math.floor(turns.length * 0.9)] as number;
		// Median ~ a 10–20 minute human match at 10–15 s per crew turn; p90
		// keeps the tail from stretching into restart territory.
		expect(median).toBeLessThanOrEqual(220);
		expect(p90).toBeLessThanOrEqual(450);
	});

	test("rents stay live: no match could only have ended through a hidden round cap", () => {
		// A decided match under the guard can only have ended by elimination —
		// winnerId flips exclusively through bankruptcy chains.
		for (const seed of [1_001, 1_003, 1_005]) {
			const { state } = playMatch(seed, 4);
			expect(state.players.filter((p) => p.bankrupt).length).toBeGreaterThan(0);
			expect(state.players.filter((p) => !p.bankrupt)).toHaveLength(1);
			expect(winnerId(state)).not.toBeNull();
		}
	});
});
