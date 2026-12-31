import { describe, expect, it } from "vitest";
import { BOARD, BOARD_SIZE, EARTH_GRANT, EARTH_INDEX } from "./board";
import {
	createGame,
	endTurn,
	FUEL_COST,
	rollDiceAndMove,
	STARTING_CREDITS,
	TRAPPED_TURNS_LIMIT,
} from "./game";
import type { GameState, Player, Rng } from "./types";

/** rng value that makes `floor(rng * 6) + 1` resolve to die face `face`. */
function die(face: number): number {
	return (face - 0.5) / 6;
}

/** Deterministic rng cycling through the given [0,1) values. */
function fixedRng(...values: number[]): Rng {
	let i = 0;
	return () => {
		const value = values[i % values.length];
		i += 1;
		return value ?? 0;
	};
}

/** rng producing a fixed pair of dice faces on every roll. */
function diceRng(d1: number, d2: number): Rng {
	return fixedRng(die(d1), die(d2));
}

function playerAt(state: GameState, id: number, patch: Partial<Player>): void {
	const player = state.players[id];
	if (!player) throw new Error(`No player ${id}`);
	Object.assign(player, patch);
}

describe("createGame", () => {
	it("initializes 2, 3, and 4 players at Earth with starting credits", () => {
		for (const count of [2, 3, 4] as const) {
			const state = createGame(count);
			expect(state.players).toHaveLength(count);
			expect(state.currentPlayerIndex).toBe(0);
			expect(state.turnPhase).toBe("roll");
			expect(state.lastResult).toBeNull();
			for (const [id, player] of state.players.entries()) {
				expect(player.id).toBe(id);
				expect(player.pos).toBe(EARTH_INDEX);
				expect(player.credits).toBe(STARTING_CREDITS);
				expect(player.inBlackHole).toBe(false);
				expect(player.blackHoleTurns).toBe(0);
				expect(player.callsign).toBeTruthy();
			}
		}
	});

	it("assigns four distinct hull classes in seat order", () => {
		const state = createGame(4);
		const hulls = state.players.map((player) => player.hull);
		expect(new Set(hulls).size).toBe(4);
		expect(hulls).toEqual(["vanguard", "cassini", "helios", "aegis"]);
	});

	it("rejects unsupported player counts", () => {
		for (const bad of [0, 1, 5, 99]) {
			expect(() => createGame(bad as 2)).toThrowError(/Unsupported player count/);
		}
	});
});

describe("board data", () => {
	it("has 28 spaces with corners at 0, 7, 14, 21", () => {
		expect(BOARD).toHaveLength(BOARD_SIZE);
		expect(BOARD[0]?.kind).toBe("earth");
		expect(BOARD[7]?.kind).toBe("wormhole");
		expect(BOARD[14]?.kind).toBe("blackhole");
		expect(BOARD[21]?.kind).toBe("wormhole");
		expect(BOARD[27]?.name).toBe("The Moon");
		for (const [index, space] of BOARD.entries()) {
			expect(space.index).toBe(index);
		}
	});
});

describe("turn rotation", () => {
	it("cycles the active seat for 2, 3, and 4 players", () => {
		for (const count of [2, 3, 4] as const) {
			let state = createGame(count);
			const order: number[] = [];
			for (let turn = 0; turn < count * 2; turn++) {
				order.push(state.currentPlayerIndex);
				state = endTurn(state);
				expect(state.turnPhase).toBe("roll");
			}
			expect(order).toEqual(Array.from({ length: count * 2 }, (_, i) => i % count));
		}
	});
});

describe("movement & Earth payout", () => {
	it("advances clockwise and records per-tile steps", () => {
		const state = createGame(2);
		const { state: next, result } = rollDiceAndMove(state, diceRng(2, 3));
		expect(result.dice).toEqual([2, 3]);
		expect(result.total).toBe(5);
		expect(result.doubles).toBe(false);
		expect(result.steps).toEqual([1, 2, 3, 4, 5]);
		expect(result.landedOn).toBe(5);
		expect(next.players[0]?.pos).toBe(5);
		expect(next.turnPhase).toBe("end");
	});

	it("pays the Earth grant exactly once when wrapping from 26 to 2", () => {
		const state = createGame(2);
		playerAt(state, 0, { pos: 26 });
		const before = state.players[0]?.credits ?? 0;
		const { state: next, result } = rollDiceAndMove(state, diceRng(1, 3));
		expect(result.steps).toEqual([27, 0, 1, 2]);
		expect(result.landedOn).toBe(2);
		expect(result.earthGrant).toBe(true);
		expect(result.creditsDelta).toBe(EARTH_GRANT);
		expect(next.players[0]?.pos).toBe(2);
		expect(next.players[0]?.credits).toBe(before + EARTH_GRANT);
	});

	it("pays the Earth grant when landing exactly on space 0", () => {
		const state = createGame(2);
		playerAt(state, 0, { pos: 26 });
		const { state: next, result } = rollDiceAndMove(state, diceRng(1, 1));
		expect(result.steps).toEqual([27, 0]);
		expect(result.landedOn).toBe(0);
		expect(result.earthGrant).toBe(true);
		expect(next.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
	});

	it("never pays more than one grant for a single wrap", () => {
		const state = createGame(2);
		playerAt(state, 0, { pos: 20 });
		const { result } = rollDiceAndMove(state, diceRng(4, 4));
		// 20 + 8 = 28 → wraps to 0 exactly once; steps cover 21..27, 0.
		expect(result.steps).toEqual([21, 22, 23, 24, 25, 26, 27, 0]);
		expect(result.creditsDelta).toBe(EARTH_GRANT);
	});
});

describe("wormholes", () => {
	it("warps Wormhole Alpha (7 → 21) without an Earth grant", () => {
		const state = createGame(2);
		const { state: next, result } = rollDiceAndMove(state, diceRng(3, 4));
		expect(result.steps).toEqual([1, 2, 3, 4, 5, 6, 7]);
		expect(result.wormholeWarp).toEqual({ from: 7, to: 21, grant: false });
		expect(result.landedOn).toBe(21);
		expect(result.earthGrant).toBe(false);
		expect(result.creditsDelta).toBe(0);
		expect(next.players[0]?.pos).toBe(21);
	});

	it("warps Wormhole Beta (21 → 7) with a single Earth grant", () => {
		const state = createGame(2);
		playerAt(state, 0, { pos: 19 });
		const { state: next, result } = rollDiceAndMove(state, diceRng(1, 1));
		expect(result.steps).toEqual([20, 21]);
		expect(result.wormholeWarp).toEqual({ from: 21, to: 7, grant: true });
		expect(result.landedOn).toBe(7);
		expect(result.earthGrant).toBe(true);
		expect(result.creditsDelta).toBe(EARTH_GRANT);
		expect(next.players[0]?.pos).toBe(7);
		expect(next.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
	});

	it("treats warp destinations as final — no chained warps", () => {
		const state = createGame(2);
		playerAt(state, 0, { pos: 5 });
		const { state: next, result } = rollDiceAndMove(state, diceRng(1, 1));
		// Lands on 7, warps to 21 — arrival at 21 must NOT warp back to 7.
		expect(result.wormholeWarp).toEqual({ from: 7, to: 21, grant: false });
		expect(result.landedOn).toBe(21);
		expect(next.players[0]?.pos).toBe(21);
	});

	it("applies normal landing rules to a doubles escape from the Black Hole", () => {
		const state = createGame(2);
		playerAt(state, 0, { pos: 14, inBlackHole: true });
		// Max escape move is 12 (14 + 12 = 26), so an escape can never reach a
		// wormhole or pass Earth — it lands like any normal move.
		const { state: next, result } = rollDiceAndMove(state, diceRng(6, 6));
		expect(result.blackHole).toBe("freed");
		expect(result.steps).toEqual([15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26]);
		expect(result.wormholeWarp).toBeUndefined();
		expect(result.landedOn).toBe(26);
		expect(result.earthGrant).toBe(false);
		expect(result.creditsDelta).toBe(0);
		expect(next.players[0]?.pos).toBe(26);
	});
});

describe("black hole", () => {
	it("captures a ship landing on space 14", () => {
		const state = createGame(2);
		playerAt(state, 0, { pos: 12 });
		const { state: next, result } = rollDiceAndMove(state, diceRng(1, 1));
		expect(result.blackHole).toBe("captured");
		expect(result.landedOn).toBe(14);
		expect(next.players[0]?.inBlackHole).toBe(true);
		expect(next.players[0]?.blackHoleTurns).toBe(0);
	});

	it("frees a trapped ship on doubles and moves it from space 14", () => {
		const state = createGame(2);
		playerAt(state, 0, { pos: 14, inBlackHole: true, blackHoleTurns: 1 });
		const { state: next, result } = rollDiceAndMove(state, diceRng(3, 3));
		expect(result.blackHole).toBe("freed");
		expect(result.doubles).toBe(true);
		expect(result.steps).toEqual([15, 16, 17, 18, 19, 20]);
		expect(result.landedOn).toBe(20);
		expect(next.players[0]?.inBlackHole).toBe(false);
		expect(next.players[0]?.blackHoleTurns).toBe(0);
		expect(next.players[0]?.pos).toBe(20);
	});

	it("escapes by paying fuel when the trap holds (stays on space 14)", () => {
		const state = createGame(2);
		playerAt(state, 0, { pos: 14, inBlackHole: true, blackHoleTurns: 1 });
		const { state: next, result } = rollDiceAndMove(state, diceRng(1, 2));
		expect(result.blackHole).toBe("escaped-fuel");
		expect(result.steps).toEqual([]);
		expect(result.landedOn).toBe(14);
		expect(result.creditsDelta).toBe(-FUEL_COST);
		expect(next.players[0]?.inBlackHole).toBe(false);
		expect(next.players[0]?.credits).toBe(STARTING_CREDITS - FUEL_COST);
		expect(next.players[0]?.pos).toBe(14);
	});

	it("holds the trap while fuel is unaffordable, then auto-pays at the limit", () => {
		const state = createGame(2);
		playerAt(state, 0, { pos: 14, inBlackHole: true, blackHoleTurns: 0, credits: 30 });

		// Turn 1 trapped: cannot afford fuel, under the limit.
		const t1 = rollDiceAndMove(state, diceRng(1, 2));
		expect(t1.result.blackHole).toBe("trapped");
		expect(t1.state.players[0]?.blackHoleTurns).toBe(1);
		expect(t1.state.players[0]?.inBlackHole).toBe(true);
		expect(t1.state.players[0]?.credits).toBe(30);

		// Turn 2 trapped: still under the limit.
		const t2State = endTurn(endTurn(t1.state)); // back to player 0
		const t2 = rollDiceAndMove(t2State, diceRng(3, 4));
		expect(t2.result.blackHole).toBe("trapped");
		expect(t2.state.players[0]?.blackHoleTurns).toBe(2);

		// Turn 3: auto-pay clamped to 0 CR — credits never go negative.
		const t3State = endTurn(endTurn(t2.state));
		const t3 = rollDiceAndMove(t3State, diceRng(2, 3));
		expect(t3.result.blackHole).toBe("escaped-auto");
		expect(t3.result.creditsDelta).toBe(-30);
		expect(t3.state.players[0]?.credits).toBe(0);
		expect(t3.state.players[0]?.inBlackHole).toBe(false);
		expect(t3.state.players[0]?.blackHoleTurns).toBe(0);
		expect(t3.state.players[0]?.pos).toBe(14);
	});

	it("respects TRAPPED_TURNS_LIMIT as the auto-pay threshold", () => {
		expect(TRAPPED_TURNS_LIMIT).toBe(3);
	});
});

describe("phase gating & immutability", () => {
	it("refuses to roll outside the roll phase", () => {
		const state = createGame(2);
		const rolled = rollDiceAndMove(state, diceRng(1, 1));
		expect(() => rollDiceAndMove(rolled.state, diceRng(2, 2))).toThrowError(
			/Cannot roll in turn phase "end"/,
		);
	});

	it("never mutates the input state", () => {
		const state = createGame(3);
		playerAt(state, 0, { pos: 26 });
		const snapshot = JSON.parse(JSON.stringify(state)) as GameState;

		rollDiceAndMove(state, diceRng(1, 3));
		expect(state).toEqual(snapshot);

		const ended = endTurn(state);
		expect(state).toEqual(snapshot);
		expect(ended).not.toBe(state);
		expect(ended.currentPlayerIndex).toBe(1);
	});
});
