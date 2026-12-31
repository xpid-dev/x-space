import { describe, expect, it } from "vitest";
import { BLACK_HOLE_INDEX, BOARD, BOARD_SIZE, getSpace } from "./board";
import {
	BLACK_HOLE_AUTO_PAY_TURN,
	createGame,
	EARTH_GRANT,
	endTurn,
	FUEL_COST,
	payBlackHoleEscape,
	rollDiceAndMove,
	STARTING_CREDITS,
} from "./game";
import type { Dice, GameState, PlayerCount, TurnPhase } from "./types";

interface FixtureOptions {
	readonly credits?: number;
	readonly trapped?: boolean;
	readonly turns?: number;
	readonly phase?: TurnPhase;
}

function fixture(
	state: GameState,
	playerIndex: number,
	position: number,
	options: FixtureOptions = {},
): GameState {
	const players = state.players.map((player, index) =>
		index === playerIndex
			? {
					...player,
					position,
					credits: options.credits ?? player.credits,
					inBlackHole: options.trapped ?? false,
					blackHoleTurns: options.turns ?? 0,
				}
			: player,
	);
	return {
		...state,
		players,
		currentPlayerIndex: playerIndex,
		phase: options.phase ?? "awaiting-roll",
		lastRoll: null,
		pendingRoll: null,
		lastMovement: null,
	};
}

function trappedFixture(turns = 0, credits = STARTING_CREDITS): GameState {
	return fixture(createGame(2), 0, BLACK_HOLE_INDEX, { trapped: true, turns, credits });
}

describe("canonical board", () => {
	it("contains 28 unique spaces with the required corners and deck mix", () => {
		expect(BOARD).toHaveLength(BOARD_SIZE);
		expect(BOARD.map((space) => space.index)).toEqual(Array.from({ length: 28 }, (_, i) => i));
		expect(BOARD[0].name).toBe("Earth");
		expect(BOARD[7].name).toBe("Wormhole Alpha");
		expect(BOARD[14].name).toBe("Black Hole");
		expect(BOARD[21].name).toBe("Wormhole Beta");
		expect(BOARD[27].name).toBe("The Moon");
		expect(BOARD.filter((space) => space.kind === "property")).toHaveLength(16);
		expect(BOARD.filter((space) => space.kind === "galaxy")).toHaveLength(4);
		expect(BOARD.filter((space) => space.kind === "card")).toHaveLength(4);
		expect(BOARD.filter((space) => space.kind === "corner")).toHaveLength(4);
	});

	it("exposes complete rent tiers and validates board indices", () => {
		for (const space of BOARD) {
			if (space.kind === "property") expect(space.rents).toHaveLength(5);
			if (space.kind === "galaxy") expect(space.rents).toEqual([25, 50, 100, 200]);
		}
		expect(getSpace(27).name).toBe("The Moon");
		expect(() => getSpace(-1)).toThrow(RangeError);
		expect(() => getSpace(28)).toThrow(RangeError);
		expect(() => getSpace(1.5)).toThrow(RangeError);
	});
});

describe("mission creation and turn rotation", () => {
	it.each([2, 3, 4] as const)("creates %i players at Earth with starting reserves", (count) => {
		const state = createGame(count);
		expect(state.players).toHaveLength(count);
		expect(state.players.map((player) => player.position)).toEqual(Array(count).fill(0));
		expect(state.players.map((player) => player.credits)).toEqual(
			Array(count).fill(STARTING_CREDITS),
		);
		expect(new Set(state.players.map((player) => player.hull)).size).toBe(count);
		expect(state.phase).toBe("awaiting-roll");
	});

	it.each([2, 3, 4] as const)(
		"rotates through %i active players and increments the round",
		(count) => {
			let state = createGame(count);
			const order: number[] = [];
			for (let turn = 0; turn < count; turn += 1) {
				order.push(state.currentPlayerIndex);
				state = rollDiceAndMove(state, [1, 1]);
				state = endTurn(state);
			}
			expect(order).toEqual(Array.from({ length: count }, (_, index) => index));
			expect(state.currentPlayerIndex).toBe(0);
			expect(state.round).toBe(2);
		},
	);

	it("rejects unsupported player counts", () => {
		expect(() => createGame(1 as PlayerCount)).toThrow(RangeError);
		expect(() => createGame(5 as PlayerCount)).toThrow(RangeError);
	});
});

describe("movement and Earth", () => {
	it("wraps from 26 through Earth to 2 and grants exactly once", () => {
		const state = fixture(createGame(2), 0, 26);
		const next = rollDiceAndMove(state, [2, 2]);
		expect(next.players[0]?.position).toBe(2);
		expect(next.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(next.lastMovement?.path).toEqual([27, 0, 1, 2]);
		expect(next.lastMovement?.earthGrant).toBe(EARTH_GRANT);
	});

	it("grants on landing at Earth without granting twice", () => {
		const next = rollDiceAndMove(fixture(createGame(2), 0, 26), [1, 1]);
		expect(next.players[0]?.position).toBe(0);
		expect(next.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(next.lastMovement?.earthGrant).toBe(EARTH_GRANT);
	});

	it("passes the Black Hole without trapping", () => {
		const next = rollDiceAndMove(fixture(createGame(2), 0, 12), [2, 2]);
		expect(next.players[0]?.position).toBe(16);
		expect(next.players[0]?.inBlackHole).toBe(false);
		expect(next.lastMovement?.captured).toBe(false);
	});

	it("traps only on landing at the Black Hole", () => {
		const next = rollDiceAndMove(fixture(createGame(2), 0, 12), [1, 1]);
		expect(next.players[0]?.position).toBe(14);
		expect(next.players[0]?.inBlackHole).toBe(true);
		expect(next.players[0]?.blackHoleTurns).toBe(0);
		expect(next.phase).toBe("awaiting-end-turn");
		expect(next.lastMovement?.captured).toBe(true);
	});
});

describe("wormholes", () => {
	it("warps Alpha to Beta once without re-triggering the destination", () => {
		const next = rollDiceAndMove(fixture(createGame(2), 0, 5), [1, 1]);
		expect(next.players[0]?.position).toBe(21);
		expect(next.lastMovement?.warp).toMatchObject({ from: 7, to: 21 });
		expect(next.lastMovement?.warp?.path).toHaveLength(14);
		expect(next.lastMovement?.earthGrant).toBe(0);
		expect(next.players[0]?.inBlackHole).toBe(false);
	});

	it("warps Beta to Alpha, crosses Earth, and grants once", () => {
		const next = rollDiceAndMove(fixture(createGame(2), 0, 19), [1, 1]);
		expect(next.players[0]?.position).toBe(7);
		expect(next.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(next.lastMovement?.warp).toMatchObject({ from: 21, to: 7 });
		expect(next.lastMovement?.warp?.path).toContain(0);
		expect(next.lastMovement?.earthGrant).toBe(EARTH_GRANT);
	});

	it("does not trap when a warp merely passes the Black Hole", () => {
		const next = rollDiceAndMove(fixture(createGame(2), 0, 5), [1, 1]);
		expect(next.lastMovement?.warp?.path).toContain(14);
		expect(next.players[0]?.inBlackHole).toBe(false);
	});

	it("combines an Earth crossing and Alpha warp without a double grant", () => {
		const next = rollDiceAndMove(fixture(createGame(2), 0, 23), [6, 6]);
		expect(next.players[0]?.position).toBe(21);
		expect(next.lastMovement?.path).toContain(0);
		expect(next.lastMovement?.earthGrant).toBe(EARTH_GRANT);
		expect(next.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
	});
});

describe("Black Hole escape state machine", () => {
	it("frees a trapped player on doubles and moves with that roll", () => {
		const next = rollDiceAndMove(trappedFixture(2), [3, 3]);
		expect(next.players[0]?.position).toBe(20);
		expect(next.players[0]?.inBlackHole).toBe(false);
		expect(next.players[0]?.blackHoleTurns).toBe(0);
		expect(next.lastMovement?.escape).toBe("doubles");
		expect(next.lastMovement?.fuelSpent).toBe(0);
	});

	it("offers a paid escape using the pending non-double roll", () => {
		const rolled = rollDiceAndMove(trappedFixture(), [1, 2]);
		expect(rolled.phase).toBe("black-hole-choice");
		expect(rolled.pendingRoll).toEqual([1, 2]);
		expect(rolled.players[0]?.position).toBe(14);
		expect(rolled.players[0]?.blackHoleTurns).toBe(1);
		const paid = payBlackHoleEscape(rolled);
		expect(paid.players[0]?.position).toBe(17);
		expect(paid.players[0]?.credits).toBe(STARTING_CREDITS - FUEL_COST);
		expect(paid.players[0]?.inBlackHole).toBe(false);
		expect(paid.players[0]?.blackHoleTurns).toBe(0);
		expect(paid.lastMovement?.escape).toBe("paid");
		expect(paid.lastMovement?.fuelSpent).toBe(FUEL_COST);
		expect(paid.pendingRoll).toBeNull();
		expect(rolled.players[0]?.credits).toBe(STARTING_CREDITS);
	});

	it("allows declining the fuel choice without soft-locking the turn", () => {
		const rolled = rollDiceAndMove(trappedFixture(), [1, 2]);
		const ended = endTurn(rolled);
		expect(ended.currentPlayerIndex).toBe(1);
		expect(ended.phase).toBe("awaiting-roll");
		expect(ended.pendingRoll).toBeNull();
		expect(ended.lastMovement?.escape).toBe("declined");
		expect(ended.players[0]?.inBlackHole).toBe(true);
		expect(ended.players[0]?.position).toBe(14);
	});

	it("rejects unaffordable payment atomically and permits ending the turn", () => {
		const rolled = rollDiceAndMove(trappedFixture(0, FUEL_COST - 1), [1, 2]);
		expect(rolled.phase).toBe("awaiting-end-turn");
		expect(rolled.pendingRoll).toBeNull();
		expect(rolled.lastMovement?.escape).toBe("insufficient");
		expect(rolled.players[0]?.credits).toBe(FUEL_COST - 1);
		expect(() => payBlackHoleEscape(rolled)).toThrow(Error);
		expect(() => endTurn(rolled)).not.toThrow();
	});

	it("auto-pays on the third failed trapped roll when affordable", () => {
		const next = rollDiceAndMove(trappedFixture(BLACK_HOLE_AUTO_PAY_TURN - 1, 100), [1, 2]);
		expect(next.players[0]?.position).toBe(17);
		expect(next.players[0]?.credits).toBe(50);
		expect(next.players[0]?.inBlackHole).toBe(false);
		expect(next.lastMovement?.escape).toBe("auto-paid");
		expect(next.lastMovement?.fuelSpent).toBe(FUEL_COST);
	});

	it("keeps a third failed roll trapped when fuel is unaffordable", () => {
		const next = rollDiceAndMove(trappedFixture(BLACK_HOLE_AUTO_PAY_TURN - 1, 0), [1, 2]);
		expect(next.players[0]?.position).toBe(14);
		expect(next.players[0]?.blackHoleTurns).toBe(BLACK_HOLE_AUTO_PAY_TURN);
		expect(next.players[0]?.credits).toBe(0);
		expect(next.phase).toBe("awaiting-end-turn");
		expect(next.pendingRoll).toBeNull();
		expect(() => endTurn(next)).not.toThrow();
	});
});

describe("validation and immutability", () => {
	it("rejects invalid dice without changing state", () => {
		const state = createGame(2);
		const snapshot = structuredClone(state);
		expect(() => rollDiceAndMove(state, [0, 1])).toThrow(RangeError);
		expect(() => rollDiceAndMove(state, [7, 1])).toThrow(RangeError);
		expect(() => rollDiceAndMove(state, [1.5, 2])).toThrow(RangeError);
		const malformed = [1] as unknown as Dice;
		expect(() => rollDiceAndMove(state, malformed)).toThrow(RangeError);
		expect(state).toEqual(snapshot);
	});

	it("does not mutate input state or dice", () => {
		const state = fixture(createGame(3), 1, 26);
		const dice: Dice = [2, 2];
		const snapshot = structuredClone(state);
		const next = rollDiceAndMove(state, dice);
		expect(state).toEqual(snapshot);
		expect(dice).toEqual([2, 2]);
		expect(next).not.toBe(state);
		expect(next.players).not.toBe(state.players);
	});

	it("gates rolls, payments, and early turn termination by phase", () => {
		const state = createGame(2);
		expect(() => endTurn(state)).toThrow(Error);
		expect(() => payBlackHoleEscape(state)).toThrow(Error);
		const rolled = rollDiceAndMove(state, [1, 1]);
		expect(() => rollDiceAndMove(rolled, [1, 1])).toThrow(Error);
		expect(() => payBlackHoleEscape(rolled)).toThrow(Error);
	});
});
