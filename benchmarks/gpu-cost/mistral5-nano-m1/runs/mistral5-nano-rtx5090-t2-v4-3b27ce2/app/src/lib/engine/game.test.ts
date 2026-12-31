import { describe, expect, it } from "vitest";
import { BOARD, BOARD_SIZE } from "./board";
import {
	createGame,
	endTurn,
	isDiceRoll,
	payFuelToEscape,
	rollDiceAndMove,
	STARTING_CREDITS,
} from "./game";
import type { DiceRoll, DieValue, GameState, Player, PlayerCount, SpaceIndex } from "./types";

function dice(first: DieValue, second: DieValue): DiceRoll {
	return { first, second };
}

function stateAt(position: SpaceIndex, playerIndex = 0, credits = STARTING_CREDITS): GameState {
	const state = createGame(2);
	const players: Player[] = state.players.map((player, index) =>
		index === playerIndex
			? { ...player, position, credits, inBlackHole: false, blackHoleTurns: 0 }
			: player,
	);
	return {
		...state,
		players,
		currentPlayerIndex: playerIndex,
		phase: "awaiting-roll",
		pendingRoll: null,
	};
}

function trappedAt(turns = 0, credits = STARTING_CREDITS): GameState {
	const state = stateAt(14, 0, credits);
	const players: Player[] = state.players.map((player, index) =>
		index === 0 ? { ...player, inBlackHole: true, blackHoleTurns: turns } : player,
	);
	return { ...state, players, phase: "awaiting-roll", pendingRoll: null };
}

describe("board contract", () => {
	it("contains a unique, complete clockwise ring with invariant corners", () => {
		expect(BOARD).toHaveLength(BOARD_SIZE);
		expect(BOARD.map((space) => space.index)).toEqual(
			Array.from({ length: 28 }, (_, index) => index),
		);
		expect(new Set(BOARD.map((space) => space.index)).size).toBe(28);
		expect(BOARD.filter((space) => space.kind === "corner").map((space) => space.index)).toEqual([
			0, 7, 14, 21,
		]);
		expect(BOARD[27]).toMatchObject({
			name: "The Moon",
			kind: "property",
			colorGroup: "home-orbit",
		});
		expect(BOARD[26]).toMatchObject({ name: "Orbital Gateway", colorGroup: "home-orbit" });
	});

	it("provides prices and meaningful rent/deck/corner metadata for every space", () => {
		const properties = BOARD.filter((space) => space.kind === "property");
		expect(properties).toHaveLength(16);
		expect(new Set(properties.map((space) => space.colorGroup)).size).toBe(8);
		for (const space of properties) {
			expect(space.price).toBeGreaterThan(0);
			expect(space.rentTiers).toHaveLength(5);
		}
		expect(BOARD.filter((space) => space.kind === "galaxy")).toHaveLength(4);
		expect(BOARD.flatMap((space) => (space.kind === "card" ? [space.deck] : []))).toEqual([
			"anomaly",
			"transmission",
			"anomaly",
			"transmission",
		]);
		expect(BOARD[0]).toMatchObject({ corner: "earth", grant: 200 });
		expect(BOARD[7]).toMatchObject({ corner: "wormhole", pairedIndex: 21, warpDistance: 14 });
		expect(BOARD[14]).toMatchObject({ corner: "black-hole", fuelCost: 50, maxTurns: 3 });
		expect(BOARD[21]).toMatchObject({ corner: "wormhole", pairedIndex: 7, warpDistance: 14 });
	});
});

describe("game creation and turn rotation", () => {
	it.each([2, 3, 4] as const)("creates %i players at Earth without an initial grant", (count) => {
		const state = createGame(count);
		expect(state.players).toHaveLength(count);
		expect(state.players.every((player) => player.position === 0)).toBe(true);
		expect(state.players.every((player) => player.credits === STARTING_CREDITS)).toBe(true);
		expect(state.players.every((player) => !player.inBlackHole)).toBe(true);
		expect(state.players.every((player) => player.blackHoleTurns === 0)).toBe(true);
		expect(new Set(state.players.map((player) => player.hull)).size).toBe(count);
	});

	it("rejects invalid player counts", () => {
		expect(() => createGame(1 as PlayerCount)).toThrow("Player count");
		expect(() => createGame(5 as PlayerCount)).toThrow("Player count");
	});

	it.each([2, 3, 4] as const)(
		"rotates through all %i players and starts the next round",
		(count) => {
			let state = createGame(count);
			for (let index = 0; index < count; index += 1) {
				expect(state.currentPlayerIndex).toBe(index);
				state = rollDiceAndMove(state, dice(1, 2)).state;
				state = endTurn(state);
			}
			expect(state.currentPlayerIndex).toBe(0);
			expect(state.round).toBe(2);
			expect(state.turn).toBe(count + 1);
			expect(state.phase).toBe("awaiting-roll");
		},
	);

	it("cannot end a turn before rolling or roll twice", () => {
		const state = createGame(2);
		expect(() => endTurn(state)).toThrow("Roll dice");
		const rolled = rollDiceAndMove(state, dice(1, 2)).state;
		expect(() => rollDiceAndMove(rolled, dice(1, 2))).toThrow("awaiting a roll");
	});
});

describe("movement and Earth grants", () => {
	it("wraps from 26 to 2, grants once for passing Earth, and does not mutate input", () => {
		const state = stateAt(26);
		const result = rollDiceAndMove(state, dice(2, 2));
		expect(result.path).toEqual([27, 0, 1, 2]);
		expect(result.finalPosition).toBe(2);
		expect(result.state.players[0]?.credits).toBe(STARTING_CREDITS + 200);
		expect(result.events.filter((event) => event.type === "earth")).toHaveLength(1);
		expect(state.players[0]).toMatchObject({ position: 26, credits: STARTING_CREDITS });
		expect(result.state.phase).toBe("awaiting-end-turn");
	});

	it("grants on landing Earth as well as passing it", () => {
		const result = rollDiceAndMove(stateAt(26), dice(1, 1));
		expect(result.path).toEqual([27, 0]);
		expect(result.finalPosition).toBe(0);
		expect(result.state.players[0]?.credits).toBe(STARTING_CREDITS + 200);
	});

	it("validates injected dice and RNG boundaries", () => {
		expect(isDiceRoll(dice(1, 6))).toBe(true);
		expect(isDiceRoll({ first: 0, second: 2 })).toBe(false);
		expect(isDiceRoll({ first: 1, second: 7 })).toBe(false);
		expect(() => rollDiceAndMove(createGame(2), undefined, () => 1)).toThrow("[0, 1)");
		expect(() => rollDiceAndMove(createGame(2))).toThrow("RNG");
	});
});

describe("wormholes", () => {
	it("warps Alpha to Beta without a recursive second warp", () => {
		const result = rollDiceAndMove(stateAt(5), dice(1, 1));
		expect(result.path).toEqual([6, 7]);
		expect(result.warp).toMatchObject({ from: 7, to: 21 });
		expect(result.finalPosition).toBe(21);
		expect(result.state.players[0]).toMatchObject({ position: 21, credits: STARTING_CREDITS });
		expect(result.events.filter((event) => event.type === "warp")).toHaveLength(1);
	});

	it("warps Beta to Alpha, awards the Earth passage, and does not chain back", () => {
		const result = rollDiceAndMove(stateAt(19), dice(1, 1));
		expect(result.path).toEqual([20, 21]);
		expect(result.warp).toMatchObject({ from: 21, to: 7 });
		expect(result.finalPosition).toBe(7);
		expect(result.state.players[0]).toMatchObject({ position: 7, credits: STARTING_CREDITS + 200 });
		expect(result.events.filter((event) => event.type === "earth")).toEqual([
			{ type: "earth", playerId: 0, amount: 200, source: "warp" },
		]);
	});

	it("preserves a pre-warp Earth grant without awarding a second Alpha grant", () => {
		const result = rollDiceAndMove(stateAt(23), dice(6, 6));
		expect(result.path).toContain(0);
		expect(result.warp).toMatchObject({ from: 7, to: 21 });
		expect(result.state.players[0]?.credits).toBe(STARTING_CREDITS + 200);
		expect(result.events.filter((event) => event.type === "earth")).toHaveLength(1);
	});
});

describe("Black Hole", () => {
	it("traps only on landing, not when passing", () => {
		const landed = rollDiceAndMove(stateAt(12), dice(1, 1));
		expect(landed.finalPosition).toBe(14);
		expect(landed.state.players[0]).toMatchObject({
			inBlackHole: true,
			blackHoleTurns: 0,
			position: 14,
		});
		expect(landed.captured).toBe(true);

		const passed = rollDiceAndMove(stateAt(12), dice(2, 2));
		expect(passed.finalPosition).toBe(16);
		expect(passed.state.players[0]).toMatchObject({
			inBlackHole: false,
			blackHoleTurns: 0,
			position: 16,
		});
	});

	it("frees a trapped player on doubles and moves without charging fuel", () => {
		const result = rollDiceAndMove(trappedAt(1), dice(2, 2));
		expect(result.escaped).toBe(true);
		expect(result.fuelPaid).toBe(false);
		expect(result.finalPosition).toBe(18);
		expect(result.state.players[0]).toMatchObject({
			inBlackHole: false,
			blackHoleTurns: 0,
			credits: STARTING_CREDITS,
		});
	});

	it("offers a paid escape using the roll that caused the choice", () => {
		const held = rollDiceAndMove(trappedAt(0), dice(1, 2));
		expect(held.state.phase).toBe("black-hole-choice");
		expect(held.state.players[0]).toMatchObject({
			inBlackHole: true,
			blackHoleTurns: 1,
			position: 14,
		});
		const escaped = payFuelToEscape(held.state);
		expect(escaped.finalPosition).toBe(17);
		expect(escaped.fuelPaid).toBe(true);
		expect(escaped.state.players[0]).toMatchObject({
			inBlackHole: false,
			blackHoleTurns: 0,
			credits: STARTING_CREDITS - 50,
		});
		expect(() => payFuelToEscape(escaped.state)).toThrow("not available");
		expect(held.state.players[0]?.credits).toBe(STARTING_CREDITS);
	});

	it("rejects unaffordable payment without creating negative credits", () => {
		const held = rollDiceAndMove(trappedAt(0, 49), dice(1, 2));
		expect(() => payFuelToEscape(held.state)).toThrow("Insufficient credits");
		expect(held.state.players[0]?.credits).toBe(49);
		expect(endTurn(held.state).players[0]).toMatchObject({
			inBlackHole: true,
			blackHoleTurns: 1,
			credits: 49,
		});
	});

	it("auto-pays on the third trapped turn only when affordable", () => {
		const escaped = rollDiceAndMove(trappedAt(2, 500), dice(1, 2));
		expect(escaped.escaped).toBe(true);
		expect(escaped.fuelPaid).toBe(true);
		expect(escaped.finalPosition).toBe(17);
		expect(escaped.state.players[0]).toMatchObject({
			inBlackHole: false,
			blackHoleTurns: 0,
			credits: 450,
		});
		expect(escaped.events).toContainEqual({ type: "escape", playerId: 0, method: "auto-fuel" });

		const held = rollDiceAndMove(trappedAt(2, 49), dice(1, 2));
		expect(held.state.phase).toBe("awaiting-end-turn");
		expect(held.state.players[0]).toMatchObject({
			inBlackHole: true,
			blackHoleTurns: 3,
			credits: 49,
			position: 14,
		});
		expect(() => endTurn(held.state)).not.toThrow();
	});
});
