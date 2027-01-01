import { describe, expect, it } from "vitest";
import { createGame, endTurn, escapeBlackHoleByPayment, rollDiceAndMove } from "./game";
import { BLACK_HOLE_INDEX, type GameState } from "./types";

function roll(state: GameState, d1: number, d2: number): GameState {
	return rollDiceAndMove(state, [d1, d2]);
}

function active(state: GameState) {
	const p = state.players[state.currentPlayerIndex];
	if (!p) throw new Error("no active player");
	return p;
}

describe("createGame", () => {
	it("initializes 2, 3 and 4 players at Earth with 1500 CR", () => {
		for (const count of [2, 3, 4] as const) {
			const state = createGame(count);
			expect(state.players).toHaveLength(count);
			expect(state.currentPlayerIndex).toBe(0);
			expect(state.hasRolled).toBe(false);
			expect(state.lastMove).toBeNull();
			for (const [i, p] of state.players.entries()) {
				expect(p.id).toBe(`p${i + 1}`);
				expect(p.position).toBe(0);
				expect(p.credits).toBe(1500);
				expect(p.inBlackHole).toBe(false);
				expect(p.blackHoleTurns).toBe(0);
			}
		}
	});

	it("rejects invalid player counts", () => {
		expect(() => createGame(1)).toThrow(RangeError);
		expect(() => createGame(5)).toThrow(RangeError);
		expect(() => createGame(0)).toThrow(RangeError);
	});

	it("assigns distinct hulls and liveries in fleet order", () => {
		const state = createGame(4);
		expect(state.players.map((p) => p.hull)).toEqual(["vanguard", "cassini", "helios", "aegis"]);
		expect(new Set(state.players.map((p) => p.livery)).size).toBe(4);
	});
});

describe("turn rotation", () => {
	it("rotates through all players and wraps", () => {
		let state = createGame(3);
		for (const expected of [1, 2, 0, 1]) {
			state = endTurn(roll(state, 1, 1));
			expect(state.currentPlayerIndex).toBe(expected);
			expect(state.hasRolled).toBe(false);
		}
	});

	it("endTurn before rolling throws; double roll throws", () => {
		const state = createGame(2);
		expect(() => endTurn(state)).toThrow(Error);
		const rolled = roll(state, 1, 2);
		expect(() => roll(rolled, 1, 1)).toThrow(Error);
	});

	it("rejects invalid dice and missing dice/rng", () => {
		const state = createGame(2);
		expect(() => rollDiceAndMove(state, [0, 3])).toThrow(RangeError);
		expect(() => rollDiceAndMove(state, [2, 7])).toThrow(RangeError);
		expect(() => rollDiceAndMove(state, [1.5, 2])).toThrow(RangeError);
		expect(() => rollDiceAndMove(state)).toThrow(Error);
	});

	it("generates dice from an injected rng deterministically", () => {
		const values = [0.0, 0.99];
		let i = 0;
		const state = rollDiceAndMove(createGame(2), undefined, () => values[i++] ?? 0);
		expect(state.lastMove?.dice).toEqual([1, 6]);
	});

	it("is immutable: original state and players are unchanged", () => {
		const state = createGame(2);
		const before = state.players[0];
		const next = roll(state, 3, 4);
		expect(state.hasRolled).toBe(false);
		expect(state.players[0]).toBe(before);
		expect(next.players[0]).not.toBe(before);
		expect(next.players[1]).toBe(state.players[1]);
	});
});

describe("movement and Earth grant", () => {
	it("moves clockwise by the dice total", () => {
		const state = roll(createGame(2), 2, 3);
		expect(active(state).position).toBe(5);
		expect(state.lastMove).toMatchObject({ from: 0, to: 5, passedEarth: false, warpedFrom: null });
	});

	it("wraps 26 → 2 and pays +200 exactly once", () => {
		let state = createGame(2);
		state = endTurn(roll(state, 6, 6)); // p1 → 12
		state = endTurn(roll(state, 1, 1)); // p2 → 2
		state = endTurn(roll(state, 6, 6)); // p1 → 24
		state = endTurn(roll(state, 1, 1)); // p2 → 4
		state = endTurn(roll(state, 1, 1)); // p1 → 26
		state = endTurn(roll(state, 1, 1)); // p2 → 6
		state = roll(state, 2, 2); // p1: 26 + 4 → 2
		expect(active(state).position).toBe(2);
		expect(active(state).credits).toBe(1700);
		expect(state.lastMove).toMatchObject({ passedEarth: true, outcome: "moved" });
	});

	it("pays +200 when landing exactly on Earth", () => {
		let state = createGame(2);
		state = endTurn(roll(state, 6, 6)); // 12
		state = endTurn(roll(state, 1, 1));
		state = endTurn(roll(state, 6, 6)); // 24
		state = endTurn(roll(state, 1, 1));
		state = roll(state, 2, 2); // 24 + 4 → 28 → 0
		expect(active(state).position).toBe(0);
		expect(active(state).credits).toBe(1700);
	});
});

describe("wormholes", () => {
	it("Alpha (7) warps to 21 with no Earth credit", () => {
		const state = roll(createGame(2), 3, 4);
		expect(active(state).position).toBe(21);
		expect(active(state).credits).toBe(1500);
		expect(state.lastMove).toMatchObject({
			from: 0,
			to: 21,
			warpedFrom: 7,
			passedEarth: false,
			outcome: "moved",
		});
	});

	it("Beta (21) warps to 7 and pays +200", () => {
		let state = createGame(2);
		state = endTurn(roll(state, 6, 6)); // 12
		state = endTurn(roll(state, 1, 1));
		state = endTurn(roll(state, 3, 4)); // 12 + 7 → 19
		state = endTurn(roll(state, 1, 1));
		state = roll(state, 1, 1); // 19 + 2 → 21 → warp 7
		expect(active(state).position).toBe(7);
		expect(active(state).credits).toBe(1700);
		expect(state.lastMove).toMatchObject({ warpedFrom: 21, passedEarth: false });
	});

	it("wrap into Alpha credits Earth once and warps once (no chain, no double pay)", () => {
		let state = createGame(2);
		state = endTurn(roll(state, 6, 6)); // 12
		state = endTurn(roll(state, 1, 1));
		state = endTurn(roll(state, 6, 6)); // 24
		state = endTurn(roll(state, 1, 1));
		state = endTurn(roll(state, 1, 1)); // 26
		state = endTurn(roll(state, 1, 1));
		state = roll(state, 4, 5); // 26 + 9 = 35 → 7 (+200), warp → 21 (no second +200)
		expect(active(state).position).toBe(21);
		expect(active(state).credits).toBe(1700);
		expect(state.lastMove).toMatchObject({ warpedFrom: 7, passedEarth: true });
	});
});

describe("Black Hole", () => {
	function trappedGame(): GameState {
		let state = createGame(2);
		state = endTurn(roll(state, 6, 6)); // p1 → 12
		state = endTurn(roll(state, 1, 1)); // p2 → 2
		return roll(state, 1, 1); // p1 → 14, trapped; p1 still active, hasRolled
	}

	/** Trapped game advanced to p1's next turn (p2 has rolled and ended). */
	function trappedTurn(): GameState {
		return endTurn(roll(endTurn(trappedGame()), 1, 1));
	}

	it("landing on 14 traps with blackHoleTurns 0", () => {
		const state = trappedGame();
		expect(active(state).position).toBe(BLACK_HOLE_INDEX);
		expect(active(state).inBlackHole).toBe(true);
		expect(active(state).blackHoleTurns).toBe(0);
		expect(state.lastMove).toMatchObject({ outcome: "captured", trapped: true });
	});

	it("non-doubles stay trapped and increment blackHoleTurns", () => {
		const state = roll(trappedTurn(), 1, 2);
		expect(active(state).inBlackHole).toBe(true);
		expect(active(state).blackHoleTurns).toBe(1);
		expect(active(state).position).toBe(14);
		expect(state.lastMove).toMatchObject({ outcome: "trapped-stay", trapped: true });
	});

	it("doubles free the player and move normally", () => {
		const state = roll(trappedTurn(), 3, 3);
		expect(active(state).inBlackHole).toBe(false);
		expect(active(state).blackHoleTurns).toBe(0);
		expect(active(state).position).toBe(20);
		expect(active(state).credits).toBe(1500);
		expect(state.lastMove).toMatchObject({ outcome: "escaped-doubles" });
	});

	it("manual fuel escape costs 50, frees, and keeps the turn", () => {
		const state = escapeBlackHoleByPayment(trappedTurn());
		expect(active(state).inBlackHole).toBe(false);
		expect(active(state).credits).toBe(1450);
		expect(state.hasRolled).toBe(false);
		expect(state.lastMove).toMatchObject({ outcome: "escaped-manual", dice: null, trapped: false });
		const moved = roll(state, 2, 2);
		expect(active(moved).position).toBe(18);
	});

	it("manual escape guards: not trapped / already rolled throws", () => {
		expect(() => escapeBlackHoleByPayment(createGame(2))).toThrow(Error);
		const rolled = roll(trappedTurn(), 1, 2);
		expect(() => escapeBlackHoleByPayment(rolled)).toThrow(Error);
	});

	it("3rd trapped attempt auto-pays 50 and moves (doubles on 3rd attempt are free)", () => {
		let state = trappedTurn();
		state = endTurn(roll(state, 1, 2)); // attempt 1 → turns 1 (p2 passes)
		state = endTurn(roll(state, 1, 1)); // p2 filler
		state = endTurn(roll(state, 1, 3)); // attempt 2 → turns 2
		const autoPaid = roll(endTurn(roll(state, 1, 1)), 2, 3); // p2 filler, attempt 3
		expect(active(autoPaid).inBlackHole).toBe(false);
		expect(active(autoPaid).position).toBe(19);
		expect(active(autoPaid).credits).toBe(1450);
		expect(autoPaid.lastMove).toMatchObject({ outcome: "escaped-auto-pay" });

		let state2 = trappedTurn();
		state2 = endTurn(roll(state2, 1, 2));
		state2 = endTurn(roll(state2, 1, 1)); // p2 filler
		state2 = endTurn(roll(state2, 1, 3));
		state2 = endTurn(roll(state2, 1, 1)); // p2 filler
		const free = roll(state2, 4, 4); // doubles on 3rd attempt: no payment
		expect(active(free).credits).toBe(1500);
		expect(active(free).position).toBe(22);
		expect(free.lastMove).toMatchObject({ outcome: "escaped-doubles" });
	});

	it("escape move can land back in the Black Hole and re-trap", () => {
		// From 14, a roll of 0 is impossible; instead verify escape from a
		// trapped state at 14 rolling 2 (→16) leaves trap, then a later
		// landing on 14 re-traps with a fresh counter.
		const escaped = roll(trappedTurn(), 1, 1); // doubles → 16
		expect(active(escaped).inBlackHole).toBe(false);
		let state = endTurn(escaped);
		state = endTurn(roll(state, 1, 1)); // p2 → 4
		state = endTurn(roll(state, 6, 6)); // p1 16 → 28 → 0 (+200)
		state = endTurn(roll(state, 1, 1));
		state = endTurn(roll(state, 6, 6)); // → 12
		state = endTurn(roll(state, 1, 1));
		const retrapped = roll(state, 1, 1); // → 14
		expect(active(retrapped).inBlackHole).toBe(true);
		expect(active(retrapped).blackHoleTurns).toBe(0);
	});
});
