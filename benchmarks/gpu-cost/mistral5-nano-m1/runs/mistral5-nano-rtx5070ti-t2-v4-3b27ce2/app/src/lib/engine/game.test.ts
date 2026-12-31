import { describe, expect, it } from "vitest";
import { BOARD, BOARD_SIZE, CORNER_INDICES, getSpace } from "./board";
import { createGame, endTurn, payBlackHoleFuel, rollDiceAndMove } from "./game";
import {
	BLACK_HOLE_FUEL_COST,
	BLACK_HOLE_INDEX,
	EARTH_GRANT,
	EARTH_INDEX,
	STARTING_CREDITS,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
	WORMHOLE_DISTANCE,
} from "./rules";
import type { GameState, Player, PlayerCount } from "./types";

function at(state: GameState, position: number, overrides: Partial<Player> = {}): GameState {
	return {
		...state,
		players: state.players.map((player, index) =>
			index === state.currentPlayerIndex ? { ...player, position, ...overrides } : player,
		),
		awaitingEndTurn: false,
		lastRoll: null,
		lastMove: null,
	};
}

function roll(state: GameState, ...values: number[]): GameState {
	const dice = [...values];
	return rollDiceAndMove(state, () => {
		const value = dice.shift();
		if (value === undefined) throw new Error("Not enough deterministic dice");
		return value;
	});
}

describe("board data", () => {
	it("contains the canonical 28-space ring and corner invariants", () => {
		expect(BOARD).toHaveLength(BOARD_SIZE);
		expect(BOARD.map((space) => space.index)).toEqual(Array.from({ length: 28 }, (_, i) => i));
		expect(CORNER_INDICES).toEqual([0, 7, 14, 21]);
		expect(BOARD.filter((space) => space.kind === "property")).toHaveLength(16);
		expect(BOARD.filter((space) => space.kind === "galaxy")).toHaveLength(4);
		expect(BOARD.filter((space) => space.kind === "card")).toHaveLength(4);
		expect(BOARD.filter((space) => space.kind === "corner")).toHaveLength(4);
		expect(
			BOARD.filter((space) => space.kind === "galaxy").every(
				(space) => space.color === "var(--space-galaxy)",
			),
		).toBe(true);
		expect(getSpace(7)).toMatchObject({ name: "Wormhole Alpha", destination: 21 });
		expect(getSpace(21)).toMatchObject({ name: "Wormhole Beta", destination: 7 });
		expect(getSpace(14)).toMatchObject({ name: "Black Hole", fuelCost: 50 });
	});

	it("shares canonical rule values with board data", () => {
		expect(getSpace(EARTH_INDEX)).toMatchObject({ grant: EARTH_GRANT });
		expect(getSpace(WORMHOLE_ALPHA_INDEX)).toMatchObject({ destination: WORMHOLE_BETA_INDEX });
		expect(getSpace(BLACK_HOLE_INDEX)).toMatchObject({ fuelCost: BLACK_HOLE_FUEL_COST });
		expect(WORMHOLE_DISTANCE).toBe(BOARD_SIZE / 2);
		expect(STARTING_CREDITS).toBe(1500);
	});

	it("rejects invalid board lookups", () => {
		expect(() => getSpace(-1)).toThrow(RangeError);
		expect(() => getSpace(28)).toThrow(RangeError);
		expect(() => getSpace(1.5)).toThrow(RangeError);
	});
});

describe("game setup and turns", () => {
	it.each([2, 3, 4] as PlayerCount[])("creates %i fleet seats at Earth", (count) => {
		const state = createGame(count);
		expect(state.players).toHaveLength(count);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.players.every((player) => player.position === 0)).toBe(true);
		expect(state.players.every((player) => player.credits === STARTING_CREDITS)).toBe(true);
		expect(state.players.every((player) => !player.inBlackHole)).toBe(true);
	});

	it.each([2, 3, 4] as PlayerCount[])(
		"rotates through all %i players without changing assets",
		(count) => {
			const initial = createGame(count);
			let state = initial;
			const visited: number[] = [];
			for (let turn = 0; turn < count * 2; turn += 1) {
				visited.push(state.currentPlayerIndex);
				state = endTurn(state);
			}
			expect(visited).toEqual(Array.from({ length: count * 2 }, (_, i) => i % count));
			expect(state.players).toEqual(initial.players);
		},
	);

	it("clears transient trace data on endTurn", () => {
		const rolled = roll(createGame(2), 1, 2);
		const ended = endTurn(rolled);
		expect(ended.lastRoll).toBeNull();
		expect(ended.lastMove).toBeNull();
		expect(ended.awaitingEndTurn).toBe(false);
		expect(ended.currentPlayerIndex).toBe(1);
	});

	it("validates player counts at runtime", () => {
		expect(() => createGame(1 as PlayerCount)).toThrow(RangeError);
		expect(() => createGame(5 as PlayerCount)).toThrow(RangeError);
	});
});

describe("movement and mission grants", () => {
	it("moves clockwise and awards once for passing Earth", () => {
		const state = at(createGame(2), 26);
		const moved = roll(state, 2, 2);
		expect(moved.players[0]?.position).toBe(2);
		expect(moved.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(moved.lastMove).toMatchObject({ destination: 2, earthGrants: 1, path: [27, 0, 1, 2] });
	});

	it("awards once for landing on Earth, but not merely starting there", () => {
		const landed = roll(at(createGame(2), 25), 1, 2);
		expect(landed.players[0]?.position).toBe(0);
		expect(landed.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		const started = roll(at(createGame(2), 0), 1, 1);
		expect(started.players[0]?.position).toBe(2);
		expect(started.players[0]?.credits).toBe(STARTING_CREDITS);
	});

	it("does not mutate the input state", () => {
		const state = at(createGame(2), 26);
		const snapshot = structuredClone(state);
		const moved = roll(state, 2, 2);
		expect(state).toEqual(snapshot);
		expect(moved).not.toBe(state);
		expect(moved.players).not.toBe(state.players);
	});

	it("rejects invalid dice without partial state updates", () => {
		const state = createGame(2);
		for (const value of [0, 7, 1.5, Number.NaN]) {
			expect(() => rollDiceAndMove(state, () => value)).toThrow(RangeError);
			expect(state).toEqual(createGame(2));
		}
	});

	it("ignores a roll after the turn has already rolled", () => {
		const rolled = roll(createGame(2), 1, 1);
		const again = rollDiceAndMove(rolled, () => 6);
		expect(again).toBe(rolled);
	});
});

describe("wormholes", () => {
	it("warps Alpha forward exactly once to Beta", () => {
		const moved = roll(at(createGame(2), 5), 1, 1);
		expect(moved.players[0]?.position).toBe(21);
		expect(moved.lastMove).toMatchObject({
			destination: 21,
			wormhole: { entry: 7, exit: 21 },
			earthGrants: 0,
		});
	});

	it("warps Beta through Earth to Alpha and grants 200 CR", () => {
		const moved = roll(at(createGame(2), 19), 1, 1);
		expect(moved.players[0]?.position).toBe(7);
		expect(moved.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(moved.lastMove).toMatchObject({
			destination: 7,
			wormhole: { entry: 21, exit: 7 },
			earthGrants: 1,
		});
	});
});

describe("black hole lifecycle", () => {
	it("captures a ship landing on the Black Hole", () => {
		const moved = roll(at(createGame(2), 12), 1, 1);
		expect(moved.players[0]).toMatchObject({ position: 14, inBlackHole: true, blackHoleTurns: 0 });
		expect(moved.lastMove).toMatchObject({ capture: { space: 14, blackHoleTurns: 0 } });
	});

	it("frees doubles and then resolves normal movement", () => {
		const state = at(createGame(2), 14, { inBlackHole: true, blackHoleTurns: 2 });
		const moved = roll(state, 2, 2);
		expect(moved.players[0]).toMatchObject({ position: 18, inBlackHole: false, blackHoleTurns: 0 });
		expect(moved.lastMove).toMatchObject({ release: "doubles", destination: 18 });
	});

	it("holds on a non-double and consumes that turn", () => {
		const state = at(createGame(2), 14, { inBlackHole: true });
		const held = roll(state, 1, 2);
		expect(held.players[0]).toMatchObject({ position: 14, inBlackHole: true, blackHoleTurns: 1 });
		expect(held.lastMove?.kind).toBe("held");
		expect(held.awaitingEndTurn).toBe(true);
		expect(payBlackHoleFuel(held)).toBe(held);
	});

	it("pays manual fuel without moving and requires endTurn before the next roll", () => {
		const state = at(createGame(2), 14, { inBlackHole: true, blackHoleTurns: 1 });
		const paid = payBlackHoleFuel(state);
		expect(paid.players[0]).toMatchObject({
			position: 14,
			credits: STARTING_CREDITS - BLACK_HOLE_FUEL_COST,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
		expect(paid.lastMove).toMatchObject({ kind: "paid", fuel: { source: "manual", amount: 50 } });
		expect(paid.awaitingEndTurn).toBe(true);
		const nextTurn = endTurn(endTurn(paid));
		const moved = roll(nextTurn, 1, 1);
		expect(moved.players[0]?.position).toBe(16);
	});

	it("auto-pays on the third trapped turn and retries if funds are insufficient", () => {
		const poor = at(createGame(2), 14, { inBlackHole: true, blackHoleTurns: 2, credits: 49 });
		const held = roll(poor, 1, 2);
		expect(held.players[0]).toMatchObject({ credits: 49, inBlackHole: true, blackHoleTurns: 3 });
		expect(held.lastMove?.kind).toBe("held");
		const funded = {
			...held,
			players: held.players.map((player, index) =>
				index === 0 ? { ...player, credits: 50 } : player,
			),
		};
		const autoPaid = roll(endTurn(endTurn(funded)), 1, 2);
		expect(autoPaid.players[0]).toMatchObject({
			credits: 0,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
		expect(autoPaid.lastMove).toMatchObject({ kind: "paid", fuel: { source: "auto", amount: 50 } });
	});

	it("never makes credits negative for invalid manual payments", () => {
		const poor = at(createGame(2), 14, { inBlackHole: true, credits: 49 });
		expect(payBlackHoleFuel(poor)).toBe(poor);
		const untrapped = createGame(2);
		expect(payBlackHoleFuel(untrapped)).toBe(untrapped);
	});
});
