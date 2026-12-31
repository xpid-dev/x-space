/**
 * Milestone 1 engine tests — deterministic via injected RNG (never Math.random).
 */

import { describe, expect, it } from "vitest";

import {
	BLACK_HOLE_INDEX,
	EARTH_GRANT_CR,
	FUEL_COST_CR,
	SPACE_COUNT,
	STARTING_CREDITS_CR,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
} from "./board";
import { createGame, endTurn, payFuelEscape, rollDice, rollDiceAndMove } from "./game";
import type { DieValue, GameState, Rng } from "./types";

/** RNG that replays a scripted sequence of die faces (one entry per die). */
function scriptedRng(faces: DieValue[]): Rng {
	let cursor = 0;
	return () => {
		const face = faces[cursor % faces.length];
		cursor += 1;
		if (face === undefined) {
			throw new Error("scriptedRng exhausted");
		}
		return (face - 1) / 6;
	};
}

function seatAt(state: GameState, playerIndex: number, position: number): GameState {
	return {
		...state,
		players: state.players.map((player, index) =>
			index === playerIndex ? { ...player, position } : player,
		),
	};
}

/**
 * 2-player helper: current player (0) is done (`awaiting-end`/`awaiting-fuel`);
 * plays a harmless scripted turn for player 1 ([1,2] → space 3, a galaxy) and
 * returns the state with player 0 active in `awaiting-roll`.
 */
function backToPlayerZero(state: GameState): GameState {
	let next = endTurn(state);
	next = rollDiceAndMove(next, scriptedRng([1, 2]));
	next = endTurn(next);
	return next;
}

/** Player 0 seated at space 11, rolls 3, captured by the Black Hole (awaiting-end). */
function trappedState(): GameState {
	return rollDiceAndMove(seatAt(createGame(2), 0, 11), scriptedRng([1, 2]));
}

describe("createGame", () => {
	it("initializes 2, 3 and 4 players at Earth with starting credits", () => {
		for (const count of [2, 3, 4] as const) {
			const state = createGame(count);
			expect(state.players).toHaveLength(count);
			expect(state.currentPlayerIndex).toBe(0);
			expect(state.phase).toBe("awaiting-roll");
			expect(state.round).toBe(1);
			for (const player of state.players) {
				expect(player.position).toBe(0);
				expect(player.credits).toBe(STARTING_CREDITS_CR);
				expect(player.inBlackHole).toBe(false);
				expect(player.blackHoleTurns).toBe(0);
			}
		}
	});

	it("rejects player counts outside 2–4", () => {
		expect(() => createGame(1 as 2)).toThrow(RangeError);
		expect(() => createGame(5 as 4)).toThrow(RangeError);
	});

	it("is deterministic for a given scripted rng", () => {
		const a = rollDiceAndMove(createGame(2), scriptedRng([3, 4]));
		const b = rollDiceAndMove(createGame(2), scriptedRng([3, 4]));
		expect(a).toEqual(b);
	});
});

describe("rollDice", () => {
	it("produces faces in 1..6 with correct total and doubles flag", () => {
		const roll = rollDice(scriptedRng([6, 6]));
		expect(roll.faces).toEqual([6, 6]);
		expect(roll.total).toBe(12);
		expect(roll.doubles).toBe(true);

		const mixed = rollDice(scriptedRng([1, 4]));
		expect(mixed.total).toBe(5);
		expect(mixed.doubles).toBe(false);
	});

	it("rejects rng output outside [0, 1)", () => {
		expect(() => rollDice(() => 1)).toThrow(RangeError);
		expect(() => rollDice(() => -0.1)).toThrow(RangeError);
		expect(() => rollDice(() => Number.NaN)).toThrow(RangeError);
	});
});

describe("turn rotation", () => {
	it("cycles 2 players and increments the round on wrap", () => {
		let state = createGame(2);
		expect(state.currentPlayerIndex).toBe(0);
		state = endTurn(rollDiceAndMove(state, scriptedRng([2, 3])));
		expect(state.currentPlayerIndex).toBe(1);
		expect(state.round).toBe(1);
		expect(state.phase).toBe("awaiting-roll");
		state = endTurn(rollDiceAndMove(state, scriptedRng([1, 2])));
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.round).toBe(2);
	});

	it("cycles 3 players in order", () => {
		let state = createGame(3);
		const seen = [state.currentPlayerIndex];
		for (let turn = 0; turn < 3; turn += 1) {
			state = endTurn(rollDiceAndMove(state, scriptedRng([1, 1])));
			seen.push(state.currentPlayerIndex);
		}
		expect(seen).toEqual([0, 1, 2, 0]);
		expect(state.round).toBe(2);
	});

	it("cycles 4 players in order", () => {
		let state = createGame(4);
		const seen = [state.currentPlayerIndex];
		for (let turn = 0; turn < 4; turn += 1) {
			state = endTurn(rollDiceAndMove(state, scriptedRng([2, 2])));
			seen.push(state.currentPlayerIndex);
		}
		expect(seen).toEqual([0, 1, 2, 3, 0]);
		expect(state.round).toBe(2);
	});
});

describe("movement & Earth grant", () => {
	it("advances clockwise by the roll total", () => {
		const state = rollDiceAndMove(createGame(2), scriptedRng([2, 3])); // 0 → 5
		expect(state.players[0]?.position).toBe(5);
		expect(state.players[0]?.credits).toBe(STARTING_CREDITS_CR);
		expect(state.lastMove?.from).toBe(0);
		expect(state.lastMove?.landedOn).toBe(5);
	});

	it("wraps from 26 across Earth to space 2 and pays the grant exactly once", () => {
		const state = rollDiceAndMove(seatAt(createGame(2), 0, 26), scriptedRng([2, 2])); // 26 + 4 = 30 → 2
		const player = state.players[0];
		expect(player?.position).toBe(2);
		expect(player?.credits).toBe(STARTING_CREDITS_CR + EARTH_GRANT_CR);
		expect(state.lastMove?.earthGrant).toBe(true);
		expect(state.lastMove?.path).toEqual([27, 0, 1, 2]);
		const grants = state.log.filter((event) => event.type === "earth-grant");
		expect(grants).toHaveLength(1);
	});

	it("pays the grant when landing exactly on Earth (space 0)", () => {
		const state = rollDiceAndMove(seatAt(createGame(2), 0, 26), scriptedRng([1, 1])); // 26 + 2 = 28 → 0
		const player = state.players[0];
		expect(player?.position).toBe(0);
		expect(player?.credits).toBe(STARTING_CREDITS_CR + EARTH_GRANT_CR);
		expect(state.lastMove?.path).toEqual([27, 0]);
	});

	it("does not pay the grant when Earth is not crossed", () => {
		const state = rollDiceAndMove(createGame(2), scriptedRng([1, 2])); // 0 → 3
		expect(state.players[0]?.position).toBe(3);
		expect(state.players[0]?.credits).toBe(STARTING_CREDITS_CR);
		expect(state.lastMove?.earthGrant).toBe(false);
	});

	it("records a full stepped path for the choreography director", () => {
		const state = rollDiceAndMove(createGame(2), scriptedRng([3, 3])); // 0 → 6
		expect(state.lastMove?.path).toEqual([1, 2, 3, 4, 5, 6]);
		expect(state.lastMove?.destination).toBe(6);
	});
});

describe("wormholes", () => {
	it("warps 7 → 21 without an Earth grant", () => {
		const state = rollDiceAndMove(seatAt(createGame(2), 0, 4), scriptedRng([2, 1])); // 4 + 3 = 7
		const player = state.players[0];
		expect(player?.position).toBe(WORMHOLE_BETA_INDEX);
		expect(player?.credits).toBe(STARTING_CREDITS_CR); // no grant on 7 → 21
		expect(state.lastMove?.warped).toEqual({ from: 7, to: 21 });
		expect(state.lastMove?.earthGrant).toBe(false);
	});

	it("warps 21 → 7 passing Earth and pays the grant exactly once", () => {
		const state = rollDiceAndMove(seatAt(createGame(2), 0, 18), scriptedRng([1, 2])); // 18 + 3 = 21
		const player = state.players[0];
		expect(player?.position).toBe(WORMHOLE_ALPHA_INDEX);
		expect(player?.credits).toBe(STARTING_CREDITS_CR + EARTH_GRANT_CR);
		expect(state.lastMove?.warped).toEqual({ from: 21, to: 7 });
		expect(state.lastMove?.earthGrant).toBe(true);
		const grants = state.log.filter((event) => event.type === "earth-grant");
		expect(grants).toHaveLength(1);
	});

	it("never re-triggers a warp when the warp destination is a wormhole", () => {
		// 21 → 7 lands on Wormhole Alpha; it must NOT warp back to 21.
		const state = rollDiceAndMove(seatAt(createGame(2), 0, 18), scriptedRng([1, 2]));
		expect(state.players[0]?.position).toBe(WORMHOLE_ALPHA_INDEX);
		const warps = state.log.filter((event) => event.type === "wormhole-warp");
		expect(warps).toHaveLength(1);
	});

	it("pays the Earth grant once when a wrapped move lands on Wormhole Alpha", () => {
		const state = rollDiceAndMove(seatAt(createGame(2), 0, 25), scriptedRng([4, 6])); // 25 + 10 = 35 → 7
		const player = state.players[0];
		expect(player?.position).toBe(WORMHOLE_BETA_INDEX); // warped 7 → 21
		expect(player?.credits).toBe(STARTING_CREDITS_CR + EARTH_GRANT_CR); // single grant
		const grants = state.log.filter((event) => event.type === "earth-grant");
		expect(grants).toHaveLength(1);
	});
});

describe("black hole", () => {
	it("captures on landing on space 14", () => {
		const state = trappedState();
		const player = state.players[0];
		expect(player?.position).toBe(BLACK_HOLE_INDEX);
		expect(player?.inBlackHole).toBe(true);
		expect(player?.blackHoleTurns).toBe(0);
		expect(state.lastMove?.captured).toBe(true);
		expect(state.phase).toBe("awaiting-end");
	});

	it("frees and moves the ship on a doubles roll", () => {
		const turn = backToPlayerZero(trappedState());
		expect(turn.players[0]?.inBlackHole).toBe(true);
		const state = rollDiceAndMove(turn, scriptedRng([3, 3]));
		const player = state.players[0];
		expect(player?.inBlackHole).toBe(false);
		expect(player?.blackHoleTurns).toBe(0);
		expect(player?.position).toBe((BLACK_HOLE_INDEX + 6) % SPACE_COUNT); // 20
		expect(state.phase).toBe("awaiting-end");
	});

	it("holds the ship on a non-doubles roll and enters awaiting-fuel", () => {
		const turn = backToPlayerZero(trappedState());
		const state = rollDiceAndMove(turn, scriptedRng([2, 3])); // 5, no doubles
		const player = state.players[0];
		expect(player?.inBlackHole).toBe(true);
		expect(player?.blackHoleTurns).toBe(1);
		expect(player?.position).toBe(BLACK_HOLE_INDEX); // no movement
		expect(state.lastMove).toBeNull();
		expect(state.phase).toBe("awaiting-fuel");
	});

	it("pays 50 CR fuel to escape in place", () => {
		const held = rollDiceAndMove(backToPlayerZero(trappedState()), scriptedRng([2, 3]));
		const state = payFuelEscape(held);
		const player = state.players[0];
		expect(player?.credits).toBe(STARTING_CREDITS_CR - FUEL_COST_CR);
		expect(player?.inBlackHole).toBe(false);
		expect(player?.blackHoleTurns).toBe(0);
		expect(player?.position).toBe(BLACK_HOLE_INDEX); // released in place
		expect(state.phase).toBe("awaiting-end");
	});

	it("rejects fuel payment with insufficient credits", () => {
		const held = rollDiceAndMove(backToPlayerZero(trappedState()), scriptedRng([2, 3]));
		const poor: GameState = {
			...held,
			players: held.players.map((player, index) =>
				index === 0 ? { ...player, credits: FUEL_COST_CR - 1 } : player,
			),
		};
		expect(() => payFuelEscape(poor)).toThrow(/insufficient credits/);
	});

	it("allows holding position (endTurn) while trapped", () => {
		const held = rollDiceAndMove(backToPlayerZero(trappedState()), scriptedRng([2, 3]));
		const state = endTurn(held);
		expect(state.currentPlayerIndex).toBe(1);
		expect(state.players[0]?.inBlackHole).toBe(true);
		expect(state.phase).toBe("awaiting-roll");
	});

	it("auto-pays fuel on the third trapped turn and moves", () => {
		// Trapped turn 1: non-doubles hold (blackHoleTurns 0 → 1).
		let state = rollDiceAndMove(backToPlayerZero(trappedState()), scriptedRng([2, 4]));
		expect(state.players[0]?.blackHoleTurns).toBe(1);
		// Hold position, player 2 plays, back to player 0.
		state = backToPlayerZero(state);
		// Trapped turn 2: non-doubles hold (blackHoleTurns 1 → 2).
		state = rollDiceAndMove(state, scriptedRng([3, 5]));
		expect(state.players[0]?.blackHoleTurns).toBe(2);
		state = backToPlayerZero(state);
		expect(state.players[0]?.inBlackHole).toBe(true);
		expect(state.phase).toBe("awaiting-roll");

		// Third trapped turn: auto-pay fires before the roll, ship moves.
		const rolled = rollDiceAndMove(state, scriptedRng([2, 3])); // 5
		const player = rolled.players[0];
		expect(player?.inBlackHole).toBe(false);
		expect(player?.credits).toBe(STARTING_CREDITS_CR - FUEL_COST_CR);
		expect(player?.position).toBe((BLACK_HOLE_INDEX + 5) % SPACE_COUNT);
		expect(rolled.phase).toBe("awaiting-end");
	});

	it("auto-pay bailout never drives credits negative", () => {
		const turn = backToPlayerZero(trappedState());
		const poor: GameState = {
			...turn,
			players: turn.players.map((player, index) =>
				index === 0 ? { ...player, credits: 20, blackHoleTurns: 2 } : player,
			),
		};
		const rolled = rollDiceAndMove(poor, scriptedRng([1, 2])); // 3
		const player = rolled.players[0];
		expect(player?.credits).toBe(0); // min(50, 20) burned
		expect(player?.inBlackHole).toBe(false);
		expect(player?.position).toBe((BLACK_HOLE_INDEX + 3) % SPACE_COUNT);
	});
});

describe("phase guards & immutability", () => {
	it("throws on illegal phase transitions", () => {
		const state = rollDiceAndMove(createGame(2), scriptedRng([1, 2])); // awaiting-end
		expect(() => rollDiceAndMove(state, scriptedRng([1, 2]))).toThrow(/illegal phase/);
		expect(() => payFuelEscape(state)).toThrow(/illegal phase/);
		expect(() => endTurn(state)).not.toThrow();

		const fresh = createGame(2);
		expect(() => payFuelEscape(fresh)).toThrow(/illegal phase/);
		expect(() => endTurn(fresh)).toThrow(/illegal phase/);
	});

	it("never mutates the input state", () => {
		const original = createGame(2);
		const snapshot = structuredClone(original);
		rollDiceAndMove(original, scriptedRng([5, 6]));
		expect(original).toEqual(snapshot);
	});
});
