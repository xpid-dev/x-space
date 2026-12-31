import { describe, expect, it } from "vitest";
import { BOARD, spaceAt } from "./board";
import {
	BLACK_HOLE_FUEL_COST,
	createGame,
	EARTH_GRANT,
	endTurn,
	payBlackHoleFuel,
	rollDiceAndMove,
	STARTING_CREDITS,
} from "./game";
import type { DiceRoll, Die, GameState, Player, PlayerCount } from "./types";

const dice = (a: number, b: number): DiceRoll => ({ a: a as Die, b: b as Die });

function at(
	state: GameState,
	position: number,
	playerIndex = 0,
	overrides: Partial<Player> = {},
): GameState {
	return {
		...state,
		currentPlayerIndex: playerIndex,
		phase: "rolling",
		lastMove: null,
		players: state.players.map((player, index) =>
			index === playerIndex ? { ...player, position, ...overrides } : player,
		),
	};
}

function trapped(turns = 0, credits = STARTING_CREDITS): GameState {
	return at(createGame(2), 14, 0, {
		inBlackHole: true,
		blackHoleTurns: turns,
		credits,
	});
}

describe("canonical board", () => {
	it("contains each ring index once with the required corners and space mix", () => {
		expect(BOARD).toHaveLength(28);
		expect(BOARD.map((space) => space.index)).toEqual(Array.from({ length: 28 }, (_, i) => i));
		expect(BOARD.filter((space) => space.type === "corner").map((space) => space.index)).toEqual([
			0, 7, 14, 21,
		]);
		expect(BOARD.filter((space) => space.type === "property")).toHaveLength(16);
		expect(BOARD.filter((space) => space.type === "galaxy")).toHaveLength(4);
		expect(BOARD.filter((space) => space.type === "card")).toHaveLength(4);
		for (const space of BOARD) {
			expect(spaceAt(space.index)).toBe(space);
			expect(space.name.length).toBeGreaterThan(0);
			expect(space.rent.length).toBeGreaterThan(0);
		}
		expect(spaceAt(26)).toMatchObject({ name: "Orbital Gateway", sector: "home-orbit" });
		expect(spaceAt(27)).toMatchObject({ name: "The Moon", sector: "home-orbit" });
	});
});

describe("game creation and turn rotation", () => {
	it.each([2, 3, 4] as const)("creates %i players at Earth with starting credits", (count) => {
		const state = createGame(count);
		expect(state.players).toHaveLength(count);
		expect(state.players.every((player) => player.position === 0)).toBe(true);
		expect(state.players.every((player) => player.credits === STARTING_CREDITS)).toBe(true);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.round).toBe(1);
	});

	it.each([2, 3, 4] as const)(
		"rotates through all %i players and increments round on wrap",
		(count) => {
			let state = createGame(count);
			for (let index = 0; index < count; index += 1) {
				expect(state.currentPlayerIndex).toBe(index);
				state = rollDiceAndMove(state, dice(1, 1));
				state = endTurn(state);
			}
			expect(state.currentPlayerIndex).toBe(0);
			expect(state.round).toBe(2);
			expect(state.phase).toBe("rolling");
			expect(state.lastMove).toBeNull();
		},
	);

	it("rejects invalid player counts and ending a turn before a roll", () => {
		expect(() => createGame(1 as PlayerCount)).toThrow(/player count/i);
		expect(() => endTurn(createGame(2))).toThrow(/roll/i);
	});
});

describe("movement and Earth grants", () => {
	it("wraps from 26 to 2 and awards one Earth grant", () => {
		const state = rollDiceAndMove(at(createGame(2), 26), dice(2, 2));
		const player = state.players[0];
		expect(player?.position).toBe(2);
		expect(player?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(state.lastMove?.path).toEqual([27, 0, 1, 2]);
		expect(state.lastMove?.earthGrants).toBe(1);
	});

	it("does not award a grant for merely starting at Earth", () => {
		const state = rollDiceAndMove(createGame(2), dice(1, 1));
		expect(state.players[0]?.position).toBe(2);
		expect(state.players[0]?.credits).toBe(STARTING_CREDITS);
		expect(state.lastMove?.earthGrants).toBe(0);
	});

	it("warps Alpha to Beta once without recursively warping", () => {
		const state = rollDiceAndMove(createGame(2), dice(3, 4));
		expect(state.players[0]?.position).toBe(21);
		expect(state.lastMove).toMatchObject({
			kind: "wormhole",
			origin: 0,
			destination: 21,
			earthGrants: 0,
		});
		expect(state.lastMove?.path.slice(0, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
		expect(state.lastMove?.warpPath).toEqual([
			8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21,
		]);
	});

	it("warps Beta to Alpha, crossing Earth and awarding the grant", () => {
		const state = rollDiceAndMove(at(createGame(2), 14), dice(3, 4));
		expect(state.players[0]?.position).toBe(7);
		expect(state.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(state.lastMove).toMatchObject({ kind: "wormhole", destination: 7, earthGrants: 1 });
		expect(state.lastMove?.path).toEqual([
			15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 0, 1, 2, 3, 4, 5, 6, 7,
		]);
		expect(state.lastMove?.warpPath).toEqual([22, 23, 24, 25, 26, 27, 0, 1, 2, 3, 4, 5, 6, 7]);
	});
});

describe("Black Hole", () => {
	it("captures on landing at Space 14", () => {
		const state = rollDiceAndMove(at(createGame(2), 12), dice(1, 1));
		expect(state.players[0]).toMatchObject({
			position: 14,
			inBlackHole: true,
			blackHoleTurns: 0,
		});
		expect(state.lastMove?.kind).toBe("black-hole-capture");
		expect(state.phase).toBe("escape");
		expect(() => payBlackHoleFuel(state)).toThrow(/later trapped turn/i);
	});

	it("escapes on doubles and moves normally", () => {
		const state = rollDiceAndMove(trapped(), dice(2, 2));
		expect(state.players[0]).toMatchObject({
			position: 18,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
		expect(state.lastMove).toMatchObject({ escapeReason: "doubles", fuelPaid: 0 });
	});

	it("pays fuel before a trapped turn to escape without moving", () => {
		const state = payBlackHoleFuel(trapped());
		expect(state.players[0]).toMatchObject({
			position: 14,
			credits: STARTING_CREDITS - BLACK_HOLE_FUEL_COST,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
		expect(state.lastMove).toMatchObject({ kind: "fuel-escape", escapeReason: "paid-fuel" });
		expect(state.phase).toBe("escape");
	});

	it("keeps a trapped ship in place after the first non-double", () => {
		const state = rollDiceAndMove(trapped(), dice(1, 2));
		expect(state.players[0]).toMatchObject({ position: 14, blackHoleTurns: 1, inBlackHole: true });
		expect(state.lastMove?.kind).toBe("black-hole-wait");
		expect(() => rollDiceAndMove(state, dice(1, 1))).toThrow(/already/i);
	});

	it("auto-pays fuel and moves on the third failed trapped roll", () => {
		const state = rollDiceAndMove(trapped(2), dice(1, 2));
		expect(state.players[0]).toMatchObject({
			position: 17,
			credits: STARTING_CREDITS - BLACK_HOLE_FUEL_COST,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
		expect(state.lastMove).toMatchObject({ escapeReason: "auto-fuel", fuelPaid: 50 });
	});

	it("rejects unaffordable third-turn auto-pay without mutating the trapped state", () => {
		const before = trapped(2, 0);
		expect(() => rollDiceAndMove(before, dice(1, 2))).toThrow(/insufficient/i);
		expect(before.players[0]).toMatchObject({ position: 14, credits: 0, blackHoleTurns: 2 });
		expect(before.lastMove).toBeNull();
	});

	it("rejects an unaffordable manual fuel payment without mutation", () => {
		const before = trapped(0, 0);
		expect(() => payBlackHoleFuel(before)).toThrow(/insufficient/i);
		expect(before.players[0]?.credits).toBe(0);
		expect(before.players[0]?.inBlackHole).toBe(true);
	});
});

describe("dice validation", () => {
	it.each([
		[0, 1],
		[1, 7],
		[1.5, 2],
	])("rejects invalid dice %j", (a, b) => {
		expect(() => rollDiceAndMove(createGame(2), dice(a, b))).toThrow(/dice/i);
	});
});
