import { describe, expect, it } from "vitest";
import { BOARD_SIZE } from "./board";
import {
	createGame,
	EARTH_CREDITS,
	endTurn,
	FUEL_COST,
	payBlackHoleFuel,
	rollDiceAndMove,
	STARTING_CREDITS,
} from "./game";
import { mulberry32 } from "./rng";
import type { GameState, PlayerCount } from "./types";

/**
 * Dice-driven RNG: feeds explicit die values (1–6), one value per die draw.
 * Each rollDiceAndMove call consumes exactly two values.
 */
function diceRng(dice: number[]): () => number {
	let i = 0;
	return () => {
		const die = dice[i++];
		if (die === undefined || die < 1 || die > 6) throw new Error(`scripted die exhausted at ${i}`);
		return (die - 1 + 0.5) / 6;
	};
}

/** Build a fresh state with a player pre-placed on a space (for route-specific tests). */
function stateWithPosition(
	playerIndex: number,
	position: number,
	playerCount: PlayerCount = 2,
): GameState {
	const state = createGame(playerCount);
	const nextPlayers = state.players.map((p) => ({ ...p }));
	nextPlayers[playerIndex] = { ...nextPlayers[playerIndex], position };
	return { ...state, players: nextPlayers };
}

/** Force a player into the Black Hole on `space`, with explicit prior state. */
function stateTrapped(
	playerIndex: number,
	credits = STARTING_CREDITS,
	blackHoleTurns = 0,
	playerCount: PlayerCount = 2,
): GameState {
	const state = createGame(playerCount);
	const nextPlayers = state.players.map((p) => ({ ...p }));
	nextPlayers[playerIndex] = {
		...nextPlayers[playerIndex],
		position: 14,
		credits,
		inBlackHole: true,
		blackHoleTurns,
	};
	return { ...state, players: nextPlayers };
}

describe("createGame", () => {
	it("creates a 2-player game with everyone on Earth", () => {
		const state = createGame(2);
		// M3 bumps the schema: version 3 adds cards (decks/lastCard), round, modifiers, escapeThrusters.
		expect(state.version).toBe(3);
		expect(state.players).toHaveLength(2);
		for (const p of state.players) {
			expect(p.position).toBe(0);
			expect(p.credits).toBe(STARTING_CREDITS);
			expect(p.inBlackHole).toBe(false);
			expect(p.blackHoleTurns).toBe(0);
			expect(p.escapeThrusters).toBe(0);
		}
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.dice).toBeNull();
		expect(state.lastMove).toBeNull();
		expect(state.log).toHaveLength(1);
		expect(state.round).toBe(1);
		expect(state.modifiers).toEqual({
			quickStart: false,
			turnLimit: false,
			hostileTakeover: false,
		});
		expect(state.lastCard).toBeNull();
		expect(state.cards.anomaly.deck).toHaveLength(14);
		expect(state.cards.transmission.deck).toHaveLength(14);
		expect(state.cards.anomaly.discard).toHaveLength(0);
		expect(state.cards.transmission.discard).toHaveLength(0);
	});

	it.each([2, 3, 4] as const)("creates a %i-player game", (count) => {
		const state = createGame(count);
		expect(state.players).toHaveLength(count);
		expect(state.players.map((p) => p.id)).toEqual([...Array(count).keys()]);
	});

	it("rejects unsupported player counts", () => {
		expect(() => createGame(5 as PlayerCount)).toThrow(RangeError);
		expect(() => createGame(1 as PlayerCount)).toThrow(RangeError);
	});
});

describe("endTurn", () => {
	it("advances two players and wraps", () => {
		let state = createGame(2);
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(1);
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(0);
	});

	it("advances three players and wraps", () => {
		let state = createGame(3);
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(1);
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(2);
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(0);
	});

	it("advances four players and wraps", () => {
		let state = createGame(4);
		for (const expected of [1, 2, 3, 0]) {
			state = endTurn(state);
			expect(state.currentPlayerIndex).toBe(expected);
		}
	});
});

describe("movement", () => {
	it("rolls 2d6 and advances the active player clockwise", () => {
		const state = createGame(2);
		const next = rollDiceAndMove(state, diceRng([1, 2]));
		expect(next.players[0].position).toBe(3);
		expect(next.players[0].credits).toBe(STARTING_CREDITS);
		expect(next.dice?.total).toBe(3);
		expect(next.lastMove?.path).toEqual([1, 2, 3]);
		expect(next.currentPlayerIndex).toBe(0);
	});

	it("wraps around from space 26 → 2 and pays Earth credits once", () => {
		const start = stateWithPosition(0, 26);
		const next = rollDiceAndMove(start, diceRng([1, 3])); // roll 4 → 27, 0, 1, 2
		expect(next.players[0].position).toBe(2);
		expect(next.players[0].credits).toBe(STARTING_CREDITS + EARTH_CREDITS);
		expect(next.lastMove?.earthCredits).toBe(EARTH_CREDITS);
	});

	it("pays Earth credits when landing exactly on Earth (space 0)", () => {
		const start = stateWithPosition(0, 24);
		const next = rollDiceAndMove(start, diceRng([1, 3])); // roll 4 → 25, 26, 27, 0
		expect(next.players[0].position).toBe(0);
		expect(next.players[0].credits).toBe(STARTING_CREDITS + EARTH_CREDITS);
	});

	it("never exposes the engine mutating the input state", () => {
		const before = createGame(3);
		const snapshot = JSON.stringify(before);
		rollDiceAndMove(before, diceRng([1, 3]));
		expect(JSON.stringify(before)).toEqual(snapshot);
	});
});

describe("wormholes", () => {
	it("warps forward 14 spaces from Wormhole Alpha (7 → 21) with no Earth credit", () => {
		const state = createGame(2);
		const next = rollDiceAndMove(state, diceRng([1, 6])); // roll 7 → lands 7
		expect(next.players[0].position).toBe(21);
		expect(next.lastMove?.warped).toBe(true);
		expect(next.lastMove?.landedOn).toBe(7);
		expect(next.lastMove?.path[7]).toBe(21);
		expect(next.players[0].credits).toBe(STARTING_CREDITS);
	});

	it("warps forward 14 spaces from Wormhole Beta (21 → 7) and collects +200 Earth", () => {
		const start = stateWithPosition(0, 17);
		const next = rollDiceAndMove(start, diceRng([1, 3])); // roll 4 → 18, 19, 20, 21
		expect(next.players[0].position).toBe(7);
		expect(next.lastMove?.warped).toBe(true);
		expect(next.lastMove?.landedOn).toBe(21);
		expect(next.players[0].credits).toBe(STARTING_CREDITS + EARTH_CREDITS);
		expect(next.lastMove?.path.at(-1)).toBe(7);
	});

	it("the warp never re-traps: warped players stay out of the Black Hole", () => {
		const start = stateWithPosition(0, 17);
		const next = rollDiceAndMove(start, diceRng([1, 3]));
		expect(next.players[0].inBlackHole).toBe(false);
		expect(next.players[0].blackHoleTurns).toBe(0);
	});
});

describe("black hole", () => {
	it("traps a player that lands on 14", () => {
		const start = stateWithPosition(0, 8);
		const next = rollDiceAndMove(start, diceRng([2, 4])); // roll 6 → 9…14
		expect(next.players[0].position).toBe(14);
		expect(next.players[0].inBlackHole).toBe(true);
		expect(next.players[0].blackHoleTurns).toBe(0);
		expect(next.lastMove?.trapped).toBe(true);
		expect(next.lastMove?.warped).toBe(false);
	});

	it("stays trapped on non-doubles and grows blackHoleTurns", () => {
		let state = stateTrapped(0);
		state = rollDiceAndMove(state, diceRng([1, 2])); // roll 3, not doubles
		expect(state.players[0].inBlackHole).toBe(true);
		expect(state.players[0].blackHoleTurns).toBe(1);
		expect(state.players[0].position).toBe(14);
		expect(state.players[0].credits).toBe(STARTING_CREDITS);
		state = rollDiceAndMove(state, diceRng([1, 2])); // turn 2
		expect(state.players[0].blackHoleTurns).toBe(2);
	});

	it("releases on doubles escape and moves the player", () => {
		let state = stateTrapped(0);
		state = rollDiceAndMove(state, diceRng([3, 3])); // roll 6 doubles
		expect(state.players[0].inBlackHole).toBe(false);
		expect(state.players[0].blackHoleTurns).toBe(0);
		expect(state.players[0].position).toBe(20); // 14 + 6
		expect(state.lastMove?.trapped).toBe(false);
	});

	it("auto-pays fuel on the 3rd trapped turn when affordable", () => {
		let state = stateTrapped(0, STARTING_CREDITS, 2); // survivor count 2
		state = rollDiceAndMove(state, diceRng([2, 3])); // non-doubles 5
		expect(state.players[0].inBlackHole).toBe(false);
		expect(state.players[0].credits).toBe(STARTING_CREDITS - FUEL_COST);
		expect(state.players[0].position).toBe(14); // no move on auto-pay
		expect(state.players[0].blackHoleTurns).toBe(0);
	});

	it("stays trapped on the 3rd trapped turn when unaffordable", () => {
		let state = stateTrapped(0, FUEL_COST - 1, 2);
		state = rollDiceAndMove(state, diceRng([1, 3])); // non-doubles 4
		expect(state.players[0].inBlackHole).toBe(true);
		expect(state.players[0].credits).toBe(FUEL_COST - 1);
		expect(state.players[0].blackHoleTurns).toBe(3);
	});
});

describe("payBlackHoleFuel", () => {
	it("pays fuel and frees the trapped active player (no movement)", () => {
		const state = stateTrapped(0);
		const next = payBlackHoleFuel(state);
		expect(next.players[0].inBlackHole).toBe(false);
		expect(next.players[0].credits).toBe(STARTING_CREDITS - FUEL_COST);
		expect(next.players[0].blackHoleTurns).toBe(0);
		expect(next.players[0].position).toBe(14);
		expect(next.lastMove?.dice).toBeNull();
		expect(next.log.at(-1)?.text).toContain("freed");
	});

	it("is a no-op for untrapped players", () => {
		const state = createGame(2);
		expect(payBlackHoleFuel(state)).toBe(state);
	});

	it("is a no-op when the player can't afford the fuel", () => {
		const state = stateTrapped(0, FUEL_COST - 1);
		expect(payBlackHoleFuel(state)).toBe(state);
	});

	it("never mutates the input state", () => {
		const before = stateTrapped(0);
		const snapshot = JSON.stringify(before);
		payBlackHoleFuel(before);
		expect(JSON.stringify(before)).toEqual(snapshot);
	});
});

describe("rng + immutability + logging", () => {
	it("mulberry32 is deterministic", () => {
		const a = mulberry32(42);
		const b = mulberry32(42);
		for (let i = 0; i < 10; i++) expect(a()).toBe(b());
	});

	it("caps the log at 12 entries", () => {
		// M2 adds economy entries (buy/upgrade/rent/liquidation/bankruptcy) — the feed widens from 8 to 12.
		let state = createGame(2);
		for (let i = 0; i < 9; i++) {
			state = rollDiceAndMove(state, diceRng([1, 1]));
			state = endTurn(state);
		}
		expect(state.log.length).toBeLessThanOrEqual(12);
	});

	it("only the active player moves", () => {
		let state = createGame(2);
		const positionsBefore = state.players.map((p) => p.position);
		state = rollDiceAndMove(state, diceRng([2, 1]));
		expect(state.players[1].position).toBe(positionsBefore[1]);
		expect(state.players[1].credits).toBe(STARTING_CREDITS);
	});

	it("moves exactly the active player across player rotation", () => {
		let state = createGame(3);
		state = rollDiceAndMove(state, diceRng([1, 1])); // P0 on 2
		state = endTurn(state);
		state = rollDiceAndMove(state, diceRng([1, 2])); // P1 on 3
		expect(state.players[0].position).toBe(2);
		expect(state.players[1].position).toBe(3);
		expect(state.players[2].position).toBe(0);
	});

	it("matches BOARD_SIZE for wraparound math (28 spaces)", () => {
		const state = stateWithPosition(0, BOARD_SIZE - 1);
		const next = rollDiceAndMove(state, diceRng([1, 1])); // roll 2 → 0→1
		expect(next.players[0].position).toBe(1);
		expect(next.players[0].credits).toBe(STARTING_CREDITS + EARTH_CREDITS);
	});
});
