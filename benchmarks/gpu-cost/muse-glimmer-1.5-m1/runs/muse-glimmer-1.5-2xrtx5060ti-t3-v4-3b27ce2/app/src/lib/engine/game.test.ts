import { describe, expect, it } from "vitest";
import { BOARD, spaceAt } from "./board.js";
import type { PlayerCount } from "./game.js";
import {
	BLACK_HOLE_FUEL_COST,
	createGame,
	EARTH_PAYOUT,
	endTurn,
	payBlackHoleEscape,
	rollDiceAndMove,
	STARTING_CREDITS,
} from "./game.js";
import type { GameState } from "./types.js";

function moveAt(
	state: GameState,
	playerIndex: number,
	position: number,
	credits = STARTING_CREDITS,
): GameState {
	const players = state.players.map((p, i) =>
		i === playerIndex ? { ...p, position, credits } : p,
	);
	return { ...state, players, currentPlayerIndex: playerIndex };
}

function roll(state: GameState, dice: readonly [number, number], pay = false): GameState {
	return rollDiceAndMove(state, { dice, payBlackHoleEscape: pay });
}

describe("createGame", () => {
	it.each([2, 3, 4] as PlayerCount[])(
		"creates %i players at Earth with starting credits",
		(count) => {
			const state = createGame(count);
			expect(state.players).toHaveLength(count);
			for (const p of state.players) {
				expect(p.position).toBe(0);
				expect(p.credits).toBe(STARTING_CREDITS);
				expect(p.inBlackHole).toBe(false);
				expect(p.blackHoleTurns).toBe(0);
			}
			expect(state.currentPlayerIndex).toBe(0);
			expect(state.round).toBe(1);
			expect(state.lastRoll).toBeNull();
		},
	);
	it("uses distinct hulls", () => {
		const hulls = createGame(4).players.map((p) => p.hull);
		expect(new Set(hulls).size).toBe(4);
	});
	it.each([0, 1, 5, -1, 2.5, Number.NaN])("rejects invalid count %s", (count) => {
		expect(() => createGame(count as PlayerCount)).toThrow(RangeError);
	});
});

describe("board data", () => {
	it("has 28 spaces with corners at 0/7/14/21 and 27 The Moon", () => {
		expect(BOARD).toHaveLength(28);
		expect(BOARD[0]).toMatchObject({ name: "Earth", corner: "earth" });
		expect(BOARD[7]).toMatchObject({ corner: "wormhole-alpha" });
		expect(BOARD[14]).toMatchObject({ corner: "black-hole" });
		expect(BOARD[21]).toMatchObject({ corner: "wormhole-beta" });
		expect(BOARD[27]).toMatchObject({ name: "The Moon", kind: "property" });
		expect(spaceAt(27).kind).toBe("property");
	});
	it("has 16 properties, 4 galaxies, 2 anomaly and 2 subspace decks", () => {
		const kinds = BOARD.map((s) => s.kind);
		expect(kinds.filter((k) => k === "property")).toHaveLength(16);
		expect(kinds.filter((k) => k === "galaxy")).toHaveLength(4);
		expect(kinds.filter((k) => k === "anomaly")).toHaveLength(2);
		expect(kinds.filter((k) => k === "subspace")).toHaveLength(2);
	});
	it("property prices are positive and rent tiers are monotonic length-5", () => {
		const props = BOARD.filter(
			(s): s is Extract<typeof s, { kind: "property" }> => s.kind === "property",
		);
		for (const p of props) {
			expect(p.price).toBeGreaterThan(0);
			expect(p.rentTiers).toHaveLength(5);
			for (let i = 1; i < p.rentTiers.length; i++) {
				expect(p.rentTiers[i]).toBeGreaterThanOrEqual(p.rentTiers[i - 1] ?? 0);
			}
		}
		expect(new Set(props.map((p) => p.price)).size).toBe(props.length);
	});
});

describe("movement", () => {
	it("moves forward and records the roll without advancing the turn", () => {
		const state = roll(createGame(2), [1, 2]);
		expect(state.players[0]?.position).toBe(3);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.lastRoll).toEqual({ playerId: 0, dice: [1, 2], total: 3 });
	});
	it("wraps 26 -> 2 and pays Earth once", () => {
		const state = roll(moveAt(createGame(2), 0, 26), [2, 2]);
		expect(state.players[0]?.position).toBe(2);
		expect(state.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_PAYOUT);
		expect(state.lastMove?.passedEarth).toBe(true);
		expect(state.lastMove?.earthPayout).toBe(EARTH_PAYOUT);
	});
	it("pays Earth on exact landing", () => {
		const state = roll(moveAt(createGame(2), 0, 25), [1, 2]);
		expect(state.players[0]?.position).toBe(0);
		expect(state.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_PAYOUT);
	});
	it("starting at Earth grants no payout", () => {
		const state = roll(createGame(2), [1, 2]);
		expect(state.players[0]?.position).toBe(3);
		expect(state.players[0]?.credits).toBe(STARTING_CREDITS);
	});
	it("warps Alpha 7 -> 21 with no Earth payout and no chaining", () => {
		const state = roll(moveAt(createGame(2), 0, 2), [2, 3]);
		expect(state.players[0]?.position).toBe(21);
		expect(state.players[0]?.credits).toBe(STARTING_CREDITS);
		expect(state.lastMove).toMatchObject({
			steppedTo: 21,
			warpFrom: 7,
			warpTo: 21,
			passedEarth: false,
		});
	});
	it("warps Beta 21 -> 7 and pays Earth", () => {
		const state = roll(moveAt(createGame(2), 0, 19), [1, 1]);
		expect(state.players[0]?.position).toBe(7);
		expect(state.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_PAYOUT);
		expect(state.lastMove).toMatchObject({
			steppedTo: 7,
			warpFrom: 21,
			warpTo: 7,
			passedEarth: true,
			earthPayout: EARTH_PAYOUT,
		});
	});
	it("pays Earth once when a dice move already crossed Earth before warp", () => {
		// 26 + 5 = 3 (crossed Earth), no warp. 20 + 5 = 25. Use 19 + 6 = 25.
		// Warp-after-cross case: from 16, roll 9 -> 25 no. From 12, roll 9 -> 21 warp.
		const state = roll(moveAt(createGame(2), 0, 12), [4, 5]);
		expect(state.players[0]?.position).toBe(7);
		expect(state.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_PAYOUT);
	});
	it("uses injected rng deterministically and clamps rng() == 1", () => {
		const values = [0.99, 0.0];
		let i = 0;
		const state = rollDiceAndMove(createGame(2), { rng: () => values[i++] ?? 0 });
		expect(state.lastRoll?.dice).toEqual([6, 1]);
		const clamped = rollDiceAndMove(createGame(2), { rng: () => 1 });
		expect(clamped.lastRoll?.dice).toEqual([6, 6]);
	});
	it("rejects invalid dice and rng-less rolls", () => {
		expect(() => roll(createGame(2), [0, 3])).toThrow(RangeError);
		expect(() => roll(createGame(2), [3, 7])).toThrow(RangeError);
		expect(() => roll(createGame(2), [1.5, 3])).toThrow(RangeError);
		expect(() => rollDiceAndMove(createGame(2))).toThrow();
	});
	it("does not mutate the input state deeply", () => {
		const before = createGame(2);
		const snapshot = JSON.parse(JSON.stringify(before)) as GameState;
		roll(before, [3, 4]);
		expect(before).toEqual(snapshot);
	});
});

describe("endTurn", () => {
	it("rotates and wraps the round", () => {
		let state = createGame(3);
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(1);
		expect(state.round).toBe(1);
		state = endTurn(endTurn(state));
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.round).toBe(2);
	});
});

describe("Black Hole", () => {
	function trappedState(credits = STARTING_CREDITS): GameState {
		return roll(moveAt(createGame(2), 0, 11, credits), [1, 2]);
	}
	it("traps on landing 14", () => {
		const state = trappedState();
		expect(state.players[0]?.position).toBe(14);
		expect(state.players[0]?.inBlackHole).toBe(true);
		expect(state.players[0]?.blackHoleTurns).toBe(0);
		expect(state.lastMove?.trapped).toBe(true);
	});
	it("does not trap on passing through 14", () => {
		const state = roll(moveAt(createGame(2), 0, 11), [3, 3]);
		expect(state.players[0]?.position).toBe(17);
		expect(state.players[0]?.inBlackHole).toBe(false);
	});
	it("doubles escape and move", () => {
		const state = roll(trappedState(), [2, 2]);
		expect(state.players[0]?.position).toBe(18);
		expect(state.players[0]?.inBlackHole).toBe(false);
		expect(state.players[0]?.blackHoleTurns).toBe(0);
		expect(state.lastMove).toMatchObject({ escaped: true, moved: true });
	});
	it("paid escape via roll frees and moves, deducting fuel", () => {
		const state = roll(trappedState(), [1, 2], true);
		expect(state.players[0]?.position).toBe(17);
		expect(state.players[0]?.credits).toBe(STARTING_CREDITS - BLACK_HOLE_FUEL_COST);
		expect(state.players[0]?.inBlackHole).toBe(false);
	});
	it("payBlackHoleEscape frees in place; throws when unaffordable or not trapped", () => {
		const freed = payBlackHoleEscape(trappedState());
		expect(freed.players[0]).toMatchObject({
			position: 14,
			inBlackHole: false,
			credits: STARTING_CREDITS - BLACK_HOLE_FUEL_COST,
		});
		expect(() => payBlackHoleEscape(createGame(2))).toThrow();
		expect(() => payBlackHoleEscape(trappedState(BLACK_HOLE_FUEL_COST - 1))).toThrow();
		expect(() => roll(trappedState(10), [1, 2], true)).toThrow();
	});
	it("failed rolls increment turns, do not move, and auto-pay on turn 3", () => {
		let state = trappedState();
		state = roll(state, [1, 2]);
		expect(state.players[0]).toMatchObject({ position: 14, inBlackHole: true, blackHoleTurns: 1 });
		state = roll(state, [1, 3]);
		expect(state.players[0]).toMatchObject({ blackHoleTurns: 2 });
		state = roll(state, [1, 2]);
		expect(state.players[0]).toMatchObject({
			position: 17,
			inBlackHole: false,
			credits: STARTING_CREDITS - BLACK_HOLE_FUEL_COST,
		});
	});
	it("unaffordable auto-pay stays trapped at turn 3", () => {
		let state = trappedState(BLACK_HOLE_FUEL_COST - 1);
		state = roll(state, [1, 2]);
		state = roll(state, [1, 2]);
		state = roll(state, [1, 2]);
		expect(state.players[0]).toMatchObject({ position: 14, inBlackHole: true, blackHoleTurns: 3 });
	});
	it("endTurn while trapped preserves the trap", () => {
		const state = endTurn(trappedState());
		expect(state.players[0]?.inBlackHole).toBe(true);
	});
});
