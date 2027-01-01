import { describe, expect, it } from "vitest";
import { BOARD, spaceAt } from "./board";
import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from "./game";
import { BLACK_HOLE_FUEL_COST, EARTH_GRANT, type GameState, STARTING_CREDITS } from "./types";

function stateWith(
	position: number,
	overrides: Partial<{ credits: number; inBlackHole: boolean; blackHoleTurns: number }> = {},
): GameState {
	const state = createGame(2);
	const player = state.players[0];
	if (!player) throw new Error("expected player");
	return {
		...state,
		players: [
			{ ...player, position, credits: STARTING_CREDITS, ...overrides },
			state.players[1] as GameState["players"][number],
		],
	};
}

describe("BOARD", () => {
	it("has 28 uniquely indexed spaces with corners at 0/7/14/21/27", () => {
		expect(BOARD).toHaveLength(28);
		expect(BOARD.map((s) => s.index)).toEqual(Array.from({ length: 28 }, (_, i) => i));
		expect(spaceAt(0).kind).toBe("earth");
		expect(spaceAt(7).kind).toBe("wormhole");
		expect(spaceAt(7).name).toBe("Wormhole Alpha");
		expect(spaceAt(14).kind).toBe("blackhole");
		expect(spaceAt(21).kind).toBe("wormhole");
		expect(spaceAt(21).name).toBe("Wormhole Beta");
		expect(spaceAt(27).name).toBe("The Moon");
		expect(BOARD.filter((s) => s.kind === "galaxy")).toHaveLength(4);
		expect(BOARD.filter((s) => s.kind === "anomaly")).toHaveLength(2);
		expect(BOARD.filter((s) => s.kind === "subspace")).toHaveLength(2);
	});

	it("gives every property a price and rent tiers", () => {
		for (const space of BOARD) {
			if (space.kind === "property" || space.kind === "galaxy") {
				expect(space.price).toBeGreaterThan(0);
				expect(space.rentTiers.length).toBeGreaterThanOrEqual(2);
			}
		}
	});
});

describe("createGame", () => {
	it.each([2, 3, 4] as const)("creates %i players at Earth with starting credits", (count) => {
		const state = createGame(count);
		expect(state.players).toHaveLength(count);
		expect(state.players.every((p) => p.position === 0)).toBe(true);
		expect(state.players.every((p) => p.credits === STARTING_CREDITS)).toBe(true);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.round).toBe(1);
	});

	it("rejects invalid player counts", () => {
		expect(() => createGame(1 as never)).toThrow(RangeError);
		expect(() => createGame(5 as never)).toThrow(RangeError);
		expect(() => createGame(2.5 as never)).toThrow(RangeError);
	});
});

describe("turn rotation", () => {
	it.each([2, 3, 4] as const)("rotates through %i players and wraps the round", (count) => {
		let state = createGame(count);
		for (let i = 0; i < count; i += 1) state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.round).toBe(2);
	});

	it("rolling does not advance the turn", () => {
		const { state } = rollDiceAndMove(createGame(2), [1, 2]);
		expect(state.currentPlayerIndex).toBe(0);
	});
});

describe("movement and Earth payout", () => {
	it("moves clockwise and records the stepped path", () => {
		const { state, outcome } = rollDiceAndMove(stateWith(0), [1, 2]);
		expect(state.players[0]?.position).toBe(3);
		expect(outcome.path).toEqual([1, 2, 3]);
	});

	it("wraps from 26 to 2 and grants Earth once", () => {
		const { state, outcome } = rollDiceAndMove(stateWith(26), [2, 2]);
		expect(state.players[0]?.position).toBe(2);
		expect(state.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(outcome.payout).toBe(EARTH_GRANT);
		expect(outcome.events).toContainEqual({ type: "earth-grant", amount: EARTH_GRANT });
	});

	it("grants Earth when landing exactly on 0", () => {
		const { state, outcome } = rollDiceAndMove(stateWith(24), [2, 2]);
		expect(state.players[0]?.position).toBe(0);
		expect(outcome.payout).toBe(EARTH_GRANT);
	});

	it("does not grant Earth without a wrap", () => {
		const { outcome } = rollDiceAndMove(stateWith(0), [1, 2]);
		expect(outcome.payout).toBe(0);
	});

	it("passing a wormhole without landing does not warp", () => {
		const { state, outcome } = rollDiceAndMove(stateWith(5), [2, 2]);
		expect(state.players[0]?.position).toBe(9);
		expect(outcome.warp).toBeUndefined();
	});
});

describe("wormholes", () => {
	it("Alpha (7) warps to 21 with no Earth payout", () => {
		const { state, outcome } = rollDiceAndMove(stateWith(0), [3, 4]);
		expect(state.players[0]?.position).toBe(21);
		expect(outcome.warp).toEqual({ from: 7, to: 21 });
		expect(outcome.payout).toBe(0);
		expect(outcome.events).toContainEqual({ type: "warp", from: 7, to: 21 });
	});

	it("Beta (21) warps to 7 and grants Earth", () => {
		const { state, outcome } = rollDiceAndMove(stateWith(19), [1, 1]);
		expect(state.players[0]?.position).toBe(7);
		expect(outcome.warp).toEqual({ from: 21, to: 7 });
		expect(outcome.payout).toBe(EARTH_GRANT);
		expect(state.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
	});

	it("warp does not chain back", () => {
		const { state } = rollDiceAndMove(stateWith(0), [3, 4]);
		expect(state.players[0]?.position).toBe(21);
	});
});

describe("black hole", () => {
	it("traps on landing at 14", () => {
		const { state, outcome } = rollDiceAndMove(stateWith(12), [1, 1]);
		expect(state.players[0]?.position).toBe(14);
		expect(state.players[0]?.inBlackHole).toBe(true);
		expect(state.players[0]?.blackHoleTurns).toBe(0);
		expect(outcome.events).toContainEqual({ type: "trapped" });
	});

	it("non-doubles on turns 1-2 holds position and counts turns", () => {
		const trapped = rollDiceAndMove(stateWith(12), [1, 1]).state;
		const first = rollDiceAndMove(trapped, [1, 2]).state;
		expect(first.players[0]?.position).toBe(14);
		expect(first.players[0]?.blackHoleTurns).toBe(1);
		const second = rollDiceAndMove(first, [2, 3]).state;
		expect(second.players[0]?.position).toBe(14);
		expect(second.players[0]?.blackHoleTurns).toBe(2);
		expect(second.players[0]?.inBlackHole).toBe(true);
	});

	it("doubles escape frees the ship and moves by the roll", () => {
		const trapped = rollDiceAndMove(stateWith(12), [1, 1]).state;
		const { state, outcome } = rollDiceAndMove(trapped, [3, 3]);
		expect(state.players[0]?.position).toBe(20);
		expect(state.players[0]?.inBlackHole).toBe(false);
		expect(state.players[0]?.blackHoleTurns).toBe(0);
		expect(outcome.events).toContainEqual({ type: "escaped", via: "doubles", cost: 0 });
		expect(outcome.path).toEqual([15, 16, 17, 18, 19, 20]);
	});

	it("third trapped turn auto-pays fuel and moves", () => {
		const trapped = rollDiceAndMove(stateWith(12), [1, 1]).state;
		let state = rollDiceAndMove(trapped, [1, 2]).state;
		state = rollDiceAndMove(state, [2, 3]).state;
		const { state: freed, outcome } = rollDiceAndMove(state, [1, 2]);
		expect(freed.players[0]?.credits).toBe(STARTING_CREDITS - BLACK_HOLE_FUEL_COST);
		expect(freed.players[0]?.inBlackHole).toBe(false);
		expect(freed.players[0]?.position).toBe(17);
		expect(outcome.events).toContainEqual({
			type: "escaped",
			via: "fuel",
			cost: BLACK_HOLE_FUEL_COST,
		});
	});

	it("auto-pay floors credits at 0", () => {
		const trapped = stateWith(14, { inBlackHole: true, blackHoleTurns: 2, credits: 20 });
		const { state } = rollDiceAndMove(trapped, [1, 2]);
		expect(state.players[0]?.credits).toBe(0);
		expect(state.players[0]?.position).toBe(17);
	});

	it("manual fuel escape frees without moving", () => {
		const trapped = stateWith(14, { inBlackHole: true, blackHoleTurns: 1 });
		const freed = payBlackHoleEscape(trapped);
		expect(freed.players[0]?.position).toBe(14);
		expect(freed.players[0]?.credits).toBe(STARTING_CREDITS - BLACK_HOLE_FUEL_COST);
		expect(freed.players[0]?.inBlackHole).toBe(false);
	});

	it("manual escape at exactly the fuel cost succeeds", () => {
		const trapped = stateWith(14, { inBlackHole: true, credits: BLACK_HOLE_FUEL_COST });
		expect(payBlackHoleEscape(trapped).players[0]?.credits).toBe(0);
	});

	it("manual escape is rejected when not trapped or underfunded", () => {
		const free = stateWith(3);
		expect(payBlackHoleEscape(free)).toBe(free);
		const poor = stateWith(14, { inBlackHole: true, credits: BLACK_HOLE_FUEL_COST - 1 });
		expect(payBlackHoleEscape(poor)).toBe(poor);
	});

	it("trapped players still consume their turn", () => {
		const trapped = stateWith(14, { inBlackHole: true });
		expect(endTurn(trapped).currentPlayerIndex).toBe(1);
	});
});

describe("immutability and validation", () => {
	it("does not mutate the input state (deeply)", () => {
		const input = stateWith(26);
		const snapshot = JSON.stringify(input);
		rollDiceAndMove(input, [2, 2]);
		expect(JSON.stringify(input)).toBe(snapshot);
	});

	it("rejects invalid dice", () => {
		const state = createGame(2);
		expect(() => rollDiceAndMove(state, [0, 3])).toThrow(RangeError);
		expect(() => rollDiceAndMove(state, [2, 7])).toThrow(RangeError);
		expect(() => rollDiceAndMove(state, [1.5, 2])).toThrow(RangeError);
		expect(() => rollDiceAndMove(state, [Number.NaN, 2])).toThrow(RangeError);
	});

	it("uses the injected rng when no dice are given", () => {
		const { outcome } = rollDiceAndMove(createGame(2), undefined, () => 0.5);
		expect(outcome.dice).toEqual([4, 4]);
	});

	it("requires dice or an rng", () => {
		expect(() => rollDiceAndMove(createGame(2))).toThrow(RangeError);
	});
});
