import { describe, expect, it } from "vitest";
import { BLACK_HOLE_INDEX, WORMHOLE_ALPHA_INDEX, WORMHOLE_BETA_INDEX } from "./board";
import {
	BLACK_HOLE_ESCAPE_FEE,
	canPayBlackHoleEscape,
	createGame,
	currentPlayer,
	EARTH_GRANT,
	endTurn,
	escapeBlackHoleByPayment,
	isPlayerCount,
	rollDiceAndMove,
	STARTING_CREDITS,
} from "./game";
import type { GameState, Player } from "./types";

/** RNG that yields the given die faces in order: 1 + floor(rng()*6) === face. */
function rngFor(faces: number[]): () => number {
	const queue = [...faces];
	return () => {
		const face = queue.shift();
		if (face === undefined) throw new Error("rng sequence exhausted");
		return (face - 1 + 0.5) / 6;
	};
}

function withPlayer(state: GameState, patch: Partial<Player>, id = 0): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === id ? { ...p, ...patch } : p)),
	};
}

describe("createGame", () => {
	it.each([2, 3, 4])("starts %i players at Earth with starting credits", (count) => {
		const state = createGame(count as 2 | 3 | 4);
		expect(state.players).toHaveLength(count);
		expect(state.players.every((p) => p.position === 0)).toBe(true);
		expect(state.players.every((p) => p.credits === STARTING_CREDITS)).toBe(true);
		expect(state.players.every((p) => !p.inBlackHole)).toBe(true);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.hasRolled).toBe(false);
		expect(state.lastRoll).toBeNull();
	});

	it("pins defaults by seat index", () => {
		const state = createGame(4);
		expect(state.players.map((p) => p.name)).toEqual([
			"VANGUARD-1",
			"CASSINI-2",
			"HELIOS-3",
			"AEGIS-4",
		]);
		expect(state.players.map((p) => p.hullIndex)).toEqual([0, 1, 2, 3]);
		expect(state.players.map((p) => p.id)).toEqual([0, 1, 2, 3]);
	});

	it.each([0, 1, 5, -2])("rejects %i players", (count) => {
		expect(() => createGame(count as 2 | 3 | 4)).toThrow(RangeError);
		expect(isPlayerCount(count)).toBe(false);
	});
});

describe("endTurn rotation", () => {
	it.each([2, 3, 4])("rotates through %i players and wraps", (count) => {
		let state = createGame(count as 2 | 3 | 4);
		for (let i = 0; i < count; i += 1) {
			expect(state.currentPlayerIndex).toBe(i);
			state = endTurn(state);
		}
		expect(state.currentPlayerIndex).toBe(0);
	});

	it("clears hasRolled and lastRoll", () => {
		const rolled = rollDiceAndMove(createGame(2), rngFor([2, 3]));
		expect(rolled.hasRolled).toBe(true);
		const next = endTurn(rolled);
		expect(next.hasRolled).toBe(false);
		expect(next.lastRoll).toBeNull();
		expect(next.currentPlayerIndex).toBe(1);
	});
});

describe("rollDiceAndMove", () => {
	it("moves by the dice total and records dice steps only", () => {
		const state = rollDiceAndMove(createGame(2), rngFor([2, 3]));
		expect(currentPlayer(state).position).toBe(5);
		expect(state.lastRoll?.dice).toEqual([2, 3]);
		expect(state.lastRoll?.path).toEqual([1, 2, 3, 4, 5]);
	});

	it("wraps 26 + 4 → 2 and pays the Earth grant once", () => {
		const start = withPlayer(createGame(2), { position: 26 });
		const state = rollDiceAndMove(start, rngFor([2, 2]));
		expect(currentPlayer(state).position).toBe(2);
		expect(currentPlayer(state).credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(state.lastRoll?.path).toEqual([27, 0, 1, 2]);
		expect(state.lastRoll?.events).toContainEqual({
			type: "earth-grant",
			amount: EARTH_GRANT,
			wraps: 1,
		});
	});

	it("pays when landing exactly on Earth", () => {
		const start = withPlayer(createGame(2), { position: 26 });
		const state = rollDiceAndMove(start, rngFor([1, 1]));
		expect(currentPlayer(state).position).toBe(0);
		expect(currentPlayer(state).credits).toBe(STARTING_CREDITS + EARTH_GRANT);
	});

	it("does not pay for a short move that stays on the same lap", () => {
		const state = rollDiceAndMove(createGame(2), rngFor([1, 2]));
		expect(currentPlayer(state).credits).toBe(STARTING_CREDITS);
	});

	it("warps Wormhole Alpha 7 → 21 with no grant and no re-warp", () => {
		const state = rollDiceAndMove(createGame(2), rngFor([3, 4]));
		expect(currentPlayer(state).position).toBe(WORMHOLE_BETA_INDEX);
		expect(currentPlayer(state).credits).toBe(STARTING_CREDITS);
		expect(state.lastRoll?.path).toEqual([1, 2, 3, 4, 5, 6, 7]);
		expect(state.lastRoll?.events).toContainEqual({
			type: "wormhole",
			from: WORMHOLE_ALPHA_INDEX,
			to: WORMHOLE_BETA_INDEX,
			grant: 0,
		});
	});

	it("warps Wormhole Beta 21 → 7 with exactly one Earth grant", () => {
		const start = withPlayer(createGame(2), { position: 19 });
		const state = rollDiceAndMove(start, rngFor([1, 1]));
		expect(currentPlayer(state).position).toBe(WORMHOLE_ALPHA_INDEX);
		expect(currentPlayer(state).credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(state.lastRoll?.events).toContainEqual({
			type: "wormhole",
			from: WORMHOLE_BETA_INDEX,
			to: WORMHOLE_ALPHA_INDEX,
			grant: EARTH_GRANT,
		});
	});

	it("passing a wormhole without landing does not warp", () => {
		const start = withPlayer(createGame(2), { position: 5 });
		const state = rollDiceAndMove(start, rngFor([2, 2]));
		expect(currentPlayer(state).position).toBe(9);
	});

	it("traps on landing on the Black Hole", () => {
		const start = withPlayer(createGame(2), { position: 12 });
		const state = rollDiceAndMove(start, rngFor([1, 1]));
		expect(currentPlayer(state).position).toBe(BLACK_HOLE_INDEX);
		expect(currentPlayer(state).inBlackHole).toBe(true);
		expect(currentPlayer(state).blackHoleTurns).toBe(0);
		expect(state.lastRoll?.events).toContainEqual({
			type: "black-hole-trap",
			position: BLACK_HOLE_INDEX,
		});
	});

	it("passing the Black Hole does not trap", () => {
		const start = withPlayer(createGame(2), { position: 13 });
		const state = rollDiceAndMove(start, rngFor([1, 2]));
		expect(currentPlayer(state).position).toBe(16);
		expect(currentPlayer(state).inBlackHole).toBe(false);
	});

	it("is a no-op once hasRolled", () => {
		const rolled = rollDiceAndMove(createGame(2), rngFor([2, 3]));
		const again = rollDiceAndMove(rolled, rngFor([6, 6]));
		expect(again).toBe(rolled);
	});

	it("never mutates the input state", () => {
		const start = createGame(2);
		const snapshot = JSON.stringify(start);
		const rolled = rollDiceAndMove(start, rngFor([6, 6]));
		expect(JSON.stringify(start)).toBe(snapshot);
		expect(rolled).not.toBe(start);
		expect(rolled.players[0]).not.toBe(start.players[0]);
	});
});

describe("Black Hole escapes", () => {
	function trapped(credits = STARTING_CREDITS): GameState {
		return withPlayer(createGame(2), { position: BLACK_HOLE_INDEX, inBlackHole: true, credits });
	}

	it("non-doubles stay trapped and count attempts", () => {
		const state = rollDiceAndMove(trapped(), rngFor([1, 2]));
		expect(currentPlayer(state).position).toBe(BLACK_HOLE_INDEX);
		expect(currentPlayer(state).inBlackHole).toBe(true);
		expect(currentPlayer(state).blackHoleTurns).toBe(1);
		expect(state.lastRoll?.path).toEqual([]);
		expect(state.hasRolled).toBe(true);
	});

	it("doubles escape and move, resetting attempts", () => {
		const start = withPlayer(trapped(), { blackHoleTurns: 2 });
		const state = rollDiceAndMove(start, rngFor([2, 2]));
		expect(currentPlayer(state).inBlackHole).toBe(false);
		expect(currentPlayer(state).blackHoleTurns).toBe(0);
		expect(currentPlayer(state).position).toBe(18);
		expect(state.lastRoll?.events[0]).toEqual({ type: "black-hole-escape", dice: [2, 2] });
	});

	it("auto-pays 50 CR on the third failed attempt", () => {
		const start = withPlayer(trapped(), { blackHoleTurns: 2 });
		const state = rollDiceAndMove(start, rngFor([1, 3]));
		expect(currentPlayer(state).inBlackHole).toBe(false);
		expect(currentPlayer(state).blackHoleTurns).toBe(0);
		expect(currentPlayer(state).credits).toBe(STARTING_CREDITS - BLACK_HOLE_ESCAPE_FEE);
		expect(state.lastRoll?.events).toContainEqual({
			type: "black-hole-auto-pay",
			amount: BLACK_HOLE_ESCAPE_FEE,
		});
	});

	it("does not auto-pay before the third attempt", () => {
		const state = rollDiceAndMove(trapped(), rngFor([1, 2]));
		expect(currentPlayer(state).inBlackHole).toBe(true);
		expect(currentPlayer(state).credits).toBe(STARTING_CREDITS);
	});

	it("stays trapped when the third attempt is unaffordable, then retries", () => {
		const poor = trapped(30);
		const third = rollDiceAndMove(withPlayer(poor, { blackHoleTurns: 2 }), rngFor([1, 2]));
		expect(currentPlayer(third).inBlackHole).toBe(true);
		expect(currentPlayer(third).credits).toBe(30);
		// A fourth failure retries the auto-pay once funds arrive.
		const richer = { ...endTurn(withPlayer(third, { credits: 100 })), currentPlayerIndex: 0 };
		const fourth = rollDiceAndMove(richer, rngFor([1, 3]));
		expect(currentPlayer(fourth).inBlackHole).toBe(false);
		expect(currentPlayer(fourth).credits).toBe(50);
	});

	it("paid escape deducts the fee, frees the player and consumes the turn", () => {
		expect(canPayBlackHoleEscape(trapped())).toBe(true);
		const state = escapeBlackHoleByPayment(trapped());
		expect(currentPlayer(state).inBlackHole).toBe(false);
		expect(currentPlayer(state).blackHoleTurns).toBe(0);
		expect(currentPlayer(state).credits).toBe(STARTING_CREDITS - BLACK_HOLE_ESCAPE_FEE);
		expect(currentPlayer(state).position).toBe(BLACK_HOLE_INDEX);
		expect(state.hasRolled).toBe(true);
		expect(state.lastRoll?.viaPayment).toBe(true);
	});

	it("paid escape is rejected when untrapped, already rolled, or unaffordable", () => {
		const free = createGame(2);
		expect(escapeBlackHoleByPayment(free)).toBe(free);
		expect(canPayBlackHoleEscape(free)).toBe(false);

		const rolled = rollDiceAndMove(trapped(), rngFor([1, 2]));
		expect(escapeBlackHoleByPayment(rolled)).toBe(rolled);

		const poor = trapped(BLACK_HOLE_ESCAPE_FEE - 1);
		expect(canPayBlackHoleEscape(poor)).toBe(false);
		expect(escapeBlackHoleByPayment(poor)).toBe(poor);
	});

	it("paid escape with exactly 50 CR leaves a 0 balance", () => {
		const state = escapeBlackHoleByPayment(trapped(BLACK_HOLE_ESCAPE_FEE));
		expect(currentPlayer(state).credits).toBe(0);
		expect(currentPlayer(state).inBlackHole).toBe(false);
	});
});
