import { describe, expect, it } from "vitest";
import { BOARD_SIZE, EARTH_GRANT, FUEL_COST, STARTING_CREDITS } from "./board";
import { createGame, endTurn, escapeBlackHole, rollDiceAndMove } from "./game";
import type { GameState } from "./types";

function at(state: GameState, position: number, credits = STARTING_CREDITS): GameState {
	const players = state.players.map((p, i) =>
		i === state.currentPlayerIndex ? { ...p, position, credits } : p,
	);
	return { ...state, players };
}

function play(state: GameState, dice: [number, number]): GameState {
	return rollDiceAndMove(state, { dice });
}

describe("createGame", () => {
	it.each([2, 3, 4])("initializes %i players at Earth with starting credits", (count) => {
		const state = createGame(count);
		expect(state.players).toHaveLength(count);
		expect(
			state.players.every(
				(p) =>
					p.position === 0 &&
					p.credits === STARTING_CREDITS &&
					!p.inBlackHole &&
					p.blackHoleTurns === 0,
			),
		).toBe(true);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.phase).toBe("awaiting-roll");
		expect(state.lastRoll).toBeNull();
		expect(state.lastEvents).toEqual([]);
	});

	it.each([0, 1, 5, 2.5, -1])("rejects invalid player count %s", (count) => {
		expect(() => createGame(count)).toThrow(RangeError);
	});
});

describe("turn rotation", () => {
	it("rotates 2 players and wraps", () => {
		let s = createGame(2);
		s = endTurn(play(s, [1, 1]));
		expect(s.currentPlayerIndex).toBe(1);
		s = endTurn(play(s, [1, 1]));
		expect(s.currentPlayerIndex).toBe(0);
	});

	it("rotates 3 and 4 players in order", () => {
		for (const count of [3, 4]) {
			let s = createGame(count);
			for (let i = 1; i <= count; i++) {
				s = endTurn(play(s, [1, 2]));
				expect(s.currentPlayerIndex).toBe(i % count);
			}
		}
	});

	it("endTurn before a roll is a no-op and clears nothing", () => {
		const s = createGame(2);
		expect(endTurn(s)).toBe(s);
	});

	it("endTurn clears lastRoll/lastEvents", () => {
		const s = endTurn(play(createGame(2), [2, 3]));
		expect(s.lastRoll).toBeNull();
		expect(s.lastEvents).toEqual([]);
	});
});

describe("movement & Earth payout", () => {
	it("moves clockwise by the dice total and emits one step per tile", () => {
		const s = play(createGame(2), [2, 3]);
		expect(s.players[0]?.position).toBe(5);
		expect(s.phase).toBe("awaiting-end-turn");
		expect(s.lastRoll).toEqual([2, 3]);
		expect(s.lastEvents.filter((e) => e.type === "step")).toHaveLength(5);
	});

	it("wraps 26 -> 2 paying Earth exactly once", () => {
		const s = play(at(createGame(2), 26), [2, 2]);
		expect(s.players[0]?.position).toBe(2);
		expect(s.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(s.lastEvents.filter((e) => e.type === "earth-payout")).toHaveLength(1);
	});

	it("landing exactly on Earth pays, passing Earth pays, short of Earth does not", () => {
		expect(play(at(createGame(2), 24), [2, 2]).players[0]?.credits).toBe(
			STARTING_CREDITS + EARTH_GRANT,
		);
		expect(play(at(createGame(2), 24), [2, 2]).players[0]?.position).toBe(0);
		expect(play(at(createGame(2), 27), [1, 1]).players[0]?.credits).toBe(
			STARTING_CREDITS + EARTH_GRANT,
		);
		expect(play(at(createGame(2), 20), [2, 2]).players[0]?.credits).toBe(STARTING_CREDITS);
	});

	it("rolling after a roll is a no-op (no double move)", () => {
		const s = play(createGame(2), [2, 3]);
		expect(rollDiceAndMove(s, { dice: [6, 6] })).toBe(s);
		expect(s.players[0]?.position).toBe(5);
	});

	it("does not mutate the input state", () => {
		const before = createGame(2);
		const snapshot = JSON.stringify(before);
		play(before, [3, 4]);
		expect(JSON.stringify(before)).toBe(snapshot);
	});

	it("uses the injected rng, mapping [0,1) to 1-6", () => {
		const draws = [0, 0.999];
		let i = 0;
		const s = rollDiceAndMove(createGame(2), { rng: () => draws[i++] ?? 0 });
		expect(s.lastRoll).toEqual([1, 6]);
	});

	it("dice takes precedence over rng", () => {
		const s = rollDiceAndMove(createGame(2), { dice: [3, 3], rng: () => 0.99 });
		expect(s.lastRoll).toEqual([3, 3]);
	});

	it("rejects invalid dice and out-of-range rng", () => {
		expect(() => rollDiceAndMove(createGame(2), { dice: [0, 3] })).toThrow(RangeError);
		expect(() => rollDiceAndMove(createGame(2), { dice: [2.5, 3] })).toThrow(RangeError);
		expect(() => rollDiceAndMove(createGame(2), { rng: () => 1 })).toThrow(RangeError);
		expect(() => rollDiceAndMove(createGame(2), {})).toThrow(RangeError);
	});
});

describe("wormholes", () => {
	it("Alpha 7 -> 21 with no Earth payout", () => {
		const s = play(at(createGame(2), 3), [2, 2]);
		expect(s.players[0]?.position).toBe(21);
		expect(s.players[0]?.credits).toBe(STARTING_CREDITS);
		expect(s.lastEvents).toContainEqual({ type: "warp", playerIndex: 0, from: 7, to: 21 });
	});

	it("Beta 21 -> 7 paying Earth once", () => {
		const s = play(at(createGame(2), 19), [1, 1]);
		expect(s.players[0]?.position).toBe(7);
		expect(s.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(s.lastEvents.filter((e) => e.type === "earth-payout")).toHaveLength(1);
	});

	it("passing a wormhole does not warp", () => {
		expect(play(at(createGame(2), 5), [2, 3]).players[0]?.position).toBe(10);
	});

	it("warp destination never re-warps (no chain)", () => {
		const s = play(at(createGame(2), 19), [1, 1]);
		expect(s.lastEvents.filter((e) => e.type === "warp")).toHaveLength(1);
	});
});

describe("Black Hole", () => {
	function trapped(): GameState {
		return play(at(createGame(2), 12), [1, 1]); // lands 14
	}

	it("landing on 14 traps with blackHoleTurns 0", () => {
		const s = trapped();
		expect(s.players[0]?.position).toBe(14);
		expect(s.players[0]?.inBlackHole).toBe(true);
		expect(s.players[0]?.blackHoleTurns).toBe(0);
		expect(s.lastEvents).toContainEqual({ type: "black-hole-capture", playerIndex: 0 });
	});

	it("passing 14 does not trap", () => {
		const s = play(at(createGame(2), 12), [2, 3]);
		expect(s.players[0]?.position).toBe(17);
		expect(s.players[0]?.inBlackHole).toBe(false);
	});

	it("doubles escape and move by the rolled total", () => {
		let s = endTurn(trapped()); // P2
		s = endTurn(play(s, [1, 1])); // back to trapped P1
		s = play(s, [3, 3]);
		expect(s.players[0]?.inBlackHole).toBe(false);
		expect(s.players[0]?.position).toBe(20);
		expect(s.lastEvents).toContainEqual({
			type: "black-hole-escape",
			playerIndex: 0,
			method: "doubles",
		});
	});

	it("failed rolls stay trapped and count turns", () => {
		let s = endTurn(trapped());
		s = endTurn(play(s, [1, 1]));
		s = play(s, [2, 3]);
		expect(s.players[0]?.position).toBe(14);
		expect(s.players[0]?.inBlackHole).toBe(true);
		expect(s.players[0]?.blackHoleTurns).toBe(1);
	});

	it("third failed roll auto-pays fuel and moves", () => {
		let s = endTurn(trapped());
		s = endTurn(play(s, [1, 1]));
		s = play(s, [2, 3]); // fail 1
		s = endTurn(s);
		s = endTurn(play(s, [1, 1]));
		s = play(s, [2, 3]); // fail 2
		s = endTurn(s);
		s = endTurn(play(s, [1, 1]));
		s = play(s, [2, 3]); // fail 3 -> auto-pay, move 5 -> 19
		expect(s.players[0]?.inBlackHole).toBe(false);
		expect(s.players[0]?.position).toBe(19);
		expect(s.players[0]?.credits).toBe(STARTING_CREDITS - FUEL_COST);
		expect(s.lastEvents).toContainEqual({
			type: "black-hole-escape",
			playerIndex: 0,
			method: "auto-pay",
		});
	});

	it("auto-pay with insufficient credits stays trapped, never negative", () => {
		let s = endTurn(trapped());
		s = endTurn(play(s, [1, 1]));
		s = play(s, [2, 3]); // fail 1
		s = endTurn(s);
		s = endTurn(play(s, [1, 1]));
		// drain credits then fail 2 and 3
		s = { ...s, players: s.players.map((p, i) => (i === 0 ? { ...p, credits: 10 } : p)) };
		s = play(s, [2, 3]); // fail 2
		s = endTurn(s);
		s = endTurn(play(s, [1, 1]));
		s = play(s, [2, 3]); // fail 3 -> cannot auto-pay
		expect(s.players[0]?.inBlackHole).toBe(true);
		expect(s.players[0]?.credits).toBe(10);
	});

	it("paid escape frees without moving and costs fuel", () => {
		let s = endTurn(trapped());
		s = endTurn(play(s, [1, 1]));
		s = escapeBlackHole(s);
		expect(s.players[0]?.inBlackHole).toBe(false);
		expect(s.players[0]?.position).toBe(14);
		expect(s.players[0]?.credits).toBe(STARTING_CREDITS - FUEL_COST);
		expect(s.lastEvents).toContainEqual({
			type: "black-hole-escape",
			playerIndex: 0,
			method: "paid",
		});
	});

	it("paid escape is a no-op when free, broke, or not awaiting-roll", () => {
		const fresh = createGame(2);
		expect(escapeBlackHole(fresh)).toBe(fresh);
		let s = endTurn(trapped());
		s = endTurn(play(s, [1, 1]));
		s = {
			...s,
			players: s.players.map((p, i) => (i === 0 ? { ...p, credits: FUEL_COST - 1 } : p)),
		};
		expect(escapeBlackHole(s)).toBe(s);
		const trappedState = trapped(); // phase awaiting-end-turn
		expect(escapeBlackHole(trappedState)).toBe(trappedState);
	});

	it("BOARD_SIZE stays 28", () => {
		expect(BOARD_SIZE).toBe(28);
	});
});
