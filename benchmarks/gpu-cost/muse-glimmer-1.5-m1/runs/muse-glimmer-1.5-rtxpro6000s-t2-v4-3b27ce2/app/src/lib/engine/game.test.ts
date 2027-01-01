import { describe, expect, it } from "vitest";
import { createGame, endTurn, escapeBlackHoleByPayment, rollDiceAndMove } from "./game.js";
import type { DiceRoll, GameState } from "./types.js";

const dice =
	(a: number, b: number): (() => DiceRoll) =>
	() =>
		[a, b] as DiceRoll;
const current = (s: GameState) => s.players[s.currentPlayerIndex] as (typeof s.players)[number];

function atPosition(state: GameState, pos: number, credits?: number): GameState {
	const players = state.players.map((p, i) =>
		i === state.currentPlayerIndex
			? { ...p, position: pos, ...(credits !== undefined ? { credits } : {}) }
			: { ...p },
	);
	return { ...state, players };
}

function advance(state: GameState): GameState {
	return endTurn(rollDiceAndMove(state, dice(1, 1)).state);
}

describe("createGame", () => {
	it.each([2, 3, 4] as const)("creates %i players at Earth with starting credits", (n) => {
		const s = createGame(n);
		expect(s.players).toHaveLength(n);
		expect(s.currentPlayerIndex).toBe(0);
		expect(s.phase).toBe("awaiting-roll");
		for (const p of s.players) {
			expect(p.position).toBe(0);
			expect(p.credits).toBe(1500);
			expect(p.inBlackHole).toBe(false);
		}
		expect(new Set(s.players.map((p) => p.hull))).toHaveLength(n);
		expect(new Set(s.players.map((p) => p.color))).toHaveLength(n);
	});

	it("rejects invalid player counts", () => {
		expect(() => createGame(5 as never)).toThrow(RangeError);
		expect(() => createGame(1 as never)).toThrow(RangeError);
		expect(() => createGame(0 as never)).toThrow(RangeError);
	});
});

describe("turn rotation", () => {
	it.each([2, 3, 4] as const)("rotates through %i players and wraps", (n) => {
		let s = createGame(n);
		for (let turn = 0; turn < n + 1; turn++) {
			expect(s.currentPlayerIndex).toBe(turn % n);
			expect(s.phase).toBe("awaiting-roll");
			s = rollDiceAndMove(s, dice(1, 1)).state;
			expect(s.phase).toBe("awaiting-end-turn");
			s = endTurn(s);
		}
	});

	it("endTurn throws before rolling", () => {
		expect(() => endTurn(createGame(2))).toThrow();
	});

	it("rolling twice without ending the turn throws", () => {
		const s = rollDiceAndMove(createGame(2), dice(1, 1)).state;
		expect(() => rollDiceAndMove(s, dice(1, 1))).toThrow();
	});
});

describe("movement and Earth grant", () => {
	it("moves clockwise and records every stepped index in path", () => {
		const { state, path, events } = rollDiceAndMove(createGame(2), dice(2, 3));
		expect(current(state).position).toBe(5);
		expect(path).toEqual([1, 2, 3, 4, 5]);
		expect(events).toContainEqual({ type: "dice", roll: [2, 3] });
		expect(events).toContainEqual({ type: "moved", to: 5 });
	});

	it("wraps 26 -> 2 and pays the Earth grant once", () => {
		const { state, path, events } = rollDiceAndMove(atPosition(createGame(2), 26), dice(2, 2));
		expect(current(state).position).toBe(2);
		expect(current(state).credits).toBe(1700);
		expect(path).toEqual([27, 0, 1, 2]);
		expect(events.filter((e) => e.type === "passed-earth")).toHaveLength(1);
	});

	it("landing exactly on Earth pays once", () => {
		const { state, events } = rollDiceAndMove(atPosition(createGame(2), 26), dice(1, 1));
		expect(current(state).position).toBe(0);
		expect(current(state).credits).toBe(1700);
		expect(events.filter((e) => e.type === "passed-earth")).toHaveLength(1);
	});

	it("passing through a wormhole without landing does not warp", () => {
		const { state, events } = rollDiceAndMove(atPosition(createGame(2), 5), dice(2, 3));
		expect(current(state).position).toBe(10);
		expect(events.some((e) => e.type === "warp")).toBe(false);
	});

	it("rejects invalid dice values", () => {
		expect(() => rollDiceAndMove(createGame(2), dice(0, 3))).toThrow(RangeError);
		expect(() => rollDiceAndMove(createGame(2), dice(1, 7))).toThrow(RangeError);
		expect(() => rollDiceAndMove(createGame(2), () => [2.5, 3] as DiceRoll)).toThrow(RangeError);
	});

	it("does not mutate the input state", () => {
		const before = createGame(2);
		const snapshot = JSON.stringify(before);
		const result = rollDiceAndMove(before, dice(6, 6));
		expect(JSON.stringify(before)).toBe(snapshot);
		expect(result.state).not.toBe(before);
		expect(result.state.players[0]).not.toBe(before.players[0]);
	});

	it("endTurn and payment do not mutate the input state", () => {
		const s = rollDiceAndMove(atPosition(createGame(2), 12), dice(1, 1)).state;
		const snapshot = JSON.stringify(s);
		endTurn(s);
		expect(JSON.stringify(s)).toBe(snapshot);
	});
});

describe("wormholes", () => {
	it("warps 7 -> 21 with no Earth grant", () => {
		const { state, path, events } = rollDiceAndMove(atPosition(createGame(2), 4), dice(1, 2));
		expect(current(state).position).toBe(21);
		expect(current(state).credits).toBe(1500);
		expect(path).toEqual([5, 6, 7, 21]);
		expect(events).toContainEqual({ type: "warp", from: 7, to: 21 });
		expect(events.some((e) => e.type === "passed-earth")).toBe(false);
	});

	it("warps 21 -> 7 passing Earth and granting exactly once", () => {
		const { state, path, events } = rollDiceAndMove(atPosition(createGame(2), 18), dice(1, 2));
		expect(current(state).position).toBe(7);
		expect(current(state).credits).toBe(1700);
		expect(path).toEqual([19, 20, 21, 7]);
		expect(events).toContainEqual({ type: "warp", from: 21, to: 7 });
		expect(events.filter((e) => e.type === "passed-earth")).toHaveLength(1);
	});

	it("does not chain warps", () => {
		const { state } = rollDiceAndMove(atPosition(createGame(2), 18), dice(1, 2));
		expect(current(state).position).toBe(7);
	});
});

describe("black hole", () => {
	it("traps on landing at 14", () => {
		const { state, events } = rollDiceAndMove(atPosition(createGame(2), 12), dice(1, 1));
		expect(current(state).position).toBe(14);
		expect(current(state).inBlackHole).toBe(true);
		expect(current(state).blackHoleTurns).toBe(0);
		expect(events).toContainEqual({ type: "black-hole-trapped" });
	});

	function trappedState(): GameState {
		// Player 0 rolls 1,1 from 12 -> 14 and is trapped; turn is awaiting-end-turn.
		return rollDiceAndMove(atPosition(createGame(2), 12), dice(1, 1)).state;
	}

	/** Start the trapped player's next turn (opponent has taken theirs). */
	function nextTrappedTurn(state: GameState): GameState {
		return endTurn(rollDiceAndMove(endTurn(state), dice(1, 1)).state);
	}

	it("non-doubles while trapped does not move and counts the turn", () => {
		const { state, path } = rollDiceAndMove(nextTrappedTurn(trappedState()), dice(1, 2));
		expect(current(state).position).toBe(14);
		expect(current(state).inBlackHole).toBe(true);
		expect(current(state).blackHoleTurns).toBe(1);
		expect(path).toEqual([]);
	});

	it("doubles escape for free and move normally", () => {
		const { state, path, events } = rollDiceAndMove(nextTrappedTurn(trappedState()), dice(2, 2));
		expect(current(state).inBlackHole).toBe(false);
		expect(current(state).blackHoleTurns).toBe(0);
		expect(current(state).position).toBe(18);
		expect(current(state).credits).toBe(1500);
		expect(path).toEqual([15, 16, 17, 18]);
		expect(events).toContainEqual({ type: "black-hole-escaped", method: "doubles" });
	});

	it("auto-pays 50 on the third trapped turn when affordable and moves", () => {
		let s = nextTrappedTurn(trappedState());
		s = nextTrappedTurn(rollDiceAndMove(s, dice(1, 2)).state);
		s = nextTrappedTurn(rollDiceAndMove(s, dice(2, 1)).state);
		const { state, path } = rollDiceAndMove(s, dice(1, 3));
		expect(current(state).inBlackHole).toBe(false);
		expect(current(state).credits).toBe(1450);
		expect(current(state).position).toBe(18);
		expect(path).toEqual([15, 16, 17, 18]);
	});

	it("auto-pay escape that lands on a wormhole appends the warp destination to path", () => {
		let s = nextTrappedTurn(trappedState());
		s = nextTrappedTurn(rollDiceAndMove(s, dice(1, 2)).state);
		s = nextTrappedTurn(rollDiceAndMove(s, dice(2, 1)).state);
		// Third trapped turn: 3+4 from 14 lands on Wormhole Beta (21), warping to 7.
		const { state, path, events } = rollDiceAndMove(s, dice(3, 4));
		expect(current(state).inBlackHole).toBe(false);
		expect(current(state).blackHoleTurns).toBe(0);
		expect(current(state).position).toBe(7);
		// 1500 - 50 auto-pay + 200 Earth grant for warping 21 -> 7.
		expect(current(state).credits).toBe(1650);
		expect(path).toEqual([15, 16, 17, 18, 19, 20, 21, 7]);
		expect(events).toContainEqual({ type: "warp", from: 21, to: 7 });
	});

	it("stays trapped on the third turn when unaffordable, never going negative", () => {
		let s = nextTrappedTurn(trappedState());
		s = nextTrappedTurn(rollDiceAndMove(s, dice(1, 2)).state);
		s = nextTrappedTurn(rollDiceAndMove(s, dice(2, 1)).state);
		const broke = atPosition(s, 14, 40);
		const { state } = rollDiceAndMove(broke, dice(1, 3));
		expect(current(state).inBlackHole).toBe(true);
		expect(current(state).credits).toBe(40);
		expect(current(state).position).toBe(14);
	});

	it("manual payment frees the player without moving and stays awaiting-roll", () => {
		const s = nextTrappedTurn(trappedState());
		const paid = escapeBlackHoleByPayment(s);
		expect(current(paid).inBlackHole).toBe(false);
		expect(current(paid).credits).toBe(1450);
		expect(current(paid).position).toBe(14);
		expect(paid.phase).toBe("awaiting-roll");
		const moved = rollDiceAndMove(paid, dice(1, 1));
		expect(current(moved.state).position).toBe(16);
	});

	it("manual payment throws when not trapped, unaffordable, or wrong phase", () => {
		expect(() => escapeBlackHoleByPayment(createGame(2))).toThrow();
		expect(() =>
			escapeBlackHoleByPayment(atPosition(nextTrappedTurn(trappedState()), 14, 10)),
		).toThrow();
		expect(() => escapeBlackHoleByPayment(trappedState())).toThrow();
	});

	it("full rotation: trapped player does not disturb other players", () => {
		const s = advance(atPosition(createGame(2), 12)); // P1 rolls 1,1 from 12 -> 14 (trapped), then ends turn
		expect(current(s).position).toBe(0); // now player 2 at 0
		expect(s.players[0]?.position).toBe(14);
		expect(s.players[0]?.inBlackHole).toBe(true);
	});
});
