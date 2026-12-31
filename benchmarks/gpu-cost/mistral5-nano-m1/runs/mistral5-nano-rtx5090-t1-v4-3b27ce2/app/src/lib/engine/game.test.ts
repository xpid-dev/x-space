import { describe, expect, it } from "vitest";
import { BOARD, BOARD_SIZE, getSpace } from "./board";
import {
	BLACK_HOLE_INDEX,
	createGame,
	DEFAULT_RNG_SEED,
	EARTH_GRANT,
	endTurn,
	FUEL_COST,
	getMovementPath,
	payFuelEscape,
	rollDiceAndMove,
	rollDiceAndMoveWithDice,
	STARTING_CREDITS,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
} from "./game";
import type { DiceResult, GameState, PlayerCount, PlayerStatus } from "./types";

function dice(first: number, second: number): DiceResult {
	return { first, second, total: first + second, doubles: first === second };
}

function at(
	state: GameState,
	position: number,
	credits = STARTING_CREDITS,
	status: PlayerStatus = { kind: "active" },
	playerIndex = 0,
): GameState {
	const players = state.players.map((player, index) =>
		index === playerIndex ? { ...player, position, credits, status } : player,
	);
	return {
		...state,
		players,
		currentPlayerIndex: playerIndex,
		turnPhase: { kind: "ready" },
		lastRoll: null,
		lastMove: null,
	};
}

function trapped(failedRolls: number, credits = STARTING_CREDITS): GameState {
	return at(createGame(2), BLACK_HOLE_INDEX, credits, { kind: "black-hole", failedRolls });
}

function activePlayer(state: GameState) {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new Error("Missing test player");
	return player;
}

describe("board configuration", () => {
	it("contains the canonical 28-space ring and all four corners", () => {
		expect(BOARD).toHaveLength(BOARD_SIZE);
		expect(BOARD.map((space) => space.index)).toEqual(Array.from({ length: 28 }, (_, i) => i));
		expect(getSpace(0)).toMatchObject({ name: "Earth", corner: "earth" });
		expect(getSpace(7)).toMatchObject({ name: "Wormhole Alpha", corner: "wormhole-alpha" });
		expect(getSpace(14)).toMatchObject({ name: "Black Hole", corner: "black-hole" });
		expect(getSpace(21)).toMatchObject({ name: "Wormhole Beta", corner: "wormhole-beta" });
		expect(getSpace(27)).toMatchObject({ name: "The Moon", kind: "property" });
	});

	it("provides prices and five rent tiers for every planet and galaxy", () => {
		const priced = BOARD.filter((space) => space.kind === "property" || space.kind === "galaxy");
		expect(priced).toHaveLength(20);
		for (const space of priced) {
			expect(space.price).toBeGreaterThan(0);
			expect(space.rents).toHaveLength(5);
		}
	});

	it("rejects invalid board indices", () => {
		expect(() => getSpace(-1)).toThrow(RangeError);
		expect(() => getSpace(28)).toThrow(RangeError);
		expect(() => getSpace(1.5)).toThrow(RangeError);
	});
});

describe("movement and turn rotation", () => {
	it.each([2, 3, 4] as const)("rotates through %i players without skipping", (count) => {
		let state = createGame(count);
		for (let turn = 0; turn < count; turn += 1) {
			expect(state.currentPlayerIndex).toBe(turn);
			state = rollDiceAndMoveWithDice(state, dice(1, 1));
			state = endTurn(state);
		}
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.players.map((player) => player.position)).toEqual(Array(count).fill(2));
	});

	it("walks every crossed tile and wraps from 26 through Earth to 2", () => {
		expect(getMovementPath(26, 4)).toEqual([27, 0, 1, 2]);
		const state = rollDiceAndMoveWithDice(at(createGame(2), 26), dice(1, 3));
		expect(activePlayer(state).position).toBe(2);
		expect(activePlayer(state).credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(state.lastMove?.normalPath).toEqual([27, 0, 1, 2]);
		expect(state.lastMove?.earthGranted).toBe(true);
	});

	it("pays when landing on Earth as well as passing it", () => {
		const state = rollDiceAndMoveWithDice(at(createGame(2), 25), dice(1, 2));
		expect(activePlayer(state).position).toBe(0);
		expect(activePlayer(state).credits).toBe(STARTING_CREDITS + EARTH_GRANT);
	});

	it("uses injected RNG values to roll two dice", () => {
		const state = rollDiceAndMove(createGame(2), () => 0.5);
		expect(state.lastRoll).toEqual(dice(4, 4));
		expect(activePlayer(state).position).toBe(8);
	});

	it("supports the pure one-argument roll API and advances its serializable seed", () => {
		const game = createGame(2);
		const first = rollDiceAndMove(game);
		expect(first.lastRoll).toEqual(dice(1, 4));
		expect(activePlayer(first).position).toBe(5);
		expect(first.rngState).toBe(2842671087);
		expect(game.rngState).toBe(DEFAULT_RNG_SEED);

		const second = rollDiceAndMove(endTurn(first));
		expect(second.lastRoll).toEqual(dice(2, 6));
		expect(second.rngState).toBe(4252137977);
	});

	it("does not trigger a wormhole when merely passing over it", () => {
		const state = rollDiceAndMoveWithDice(at(createGame(2), 6), dice(1, 1));
		expect(activePlayer(state).position).toBe(8);
		expect(state.lastMove?.warp).toBeNull();
	});

	it("warps Alpha once to Beta without chaining at the destination", () => {
		const state = rollDiceAndMoveWithDice(at(createGame(2), 5), dice(1, 1));
		expect(activePlayer(state).position).toBe(WORMHOLE_BETA_INDEX);
		expect(state.lastMove?.landingIndex).toBe(WORMHOLE_ALPHA_INDEX);
		expect(state.lastMove?.warp).toEqual({ from: 7, to: 21 });
		expect(state.lastMove?.warpPath).toHaveLength(14);
		expect(activePlayer(state).credits).toBe(STARTING_CREDITS);
	});

	it("warps Beta to Alpha, collects Earth once, and does not chain", () => {
		const state = rollDiceAndMoveWithDice(at(createGame(2), 19), dice(1, 1));
		expect(activePlayer(state).position).toBe(WORMHOLE_ALPHA_INDEX);
		expect(state.lastMove?.warp).toEqual({ from: 21, to: 7 });
		expect(state.lastMove?.warpPath).toContain(0);
		expect(activePlayer(state).credits).toBe(STARTING_CREDITS + EARTH_GRANT);
	});
});

describe("Black Hole recovery", () => {
	it("traps a commander at 14 with a zero failure counter", () => {
		const state = rollDiceAndMoveWithDice(at(createGame(2), 12), dice(1, 1));
		expect(activePlayer(state).position).toBe(14);
		expect(activePlayer(state).status).toEqual({ kind: "black-hole", failedRolls: 0 });
		expect(state.turnPhase).toEqual({ kind: "black-hole", outcome: "trapped" });
		expect(state.lastMove?.captured).toBe(true);
	});

	it("releases on doubles and moves by the rolled total", () => {
		const state = rollDiceAndMoveWithDice(trapped(1), dice(3, 3));
		expect(activePlayer(state).status).toEqual({ kind: "active" });
		expect(activePlayer(state).position).toBe(20);
		expect(state.turnPhase).toEqual({ kind: "awaiting-end" });
		expect(state.lastMove?.escape).toBe("doubles");
	});

	it("keeps a non-double trapped and offers a paid escape", () => {
		const rolled = rollDiceAndMoveWithDice(trapped(0), dice(1, 2));
		expect(activePlayer(rolled).position).toBe(14);
		expect(activePlayer(rolled).status).toEqual({ kind: "black-hole", failedRolls: 1 });
		expect(rolled.turnPhase).toEqual({ kind: "black-hole", outcome: "escape-pending" });
		expect(rolled.lastMove?.captured).toBe(true);

		const escaped = payFuelEscape(rolled);
		expect(activePlayer(escaped).status).toEqual({ kind: "active" });
		expect(activePlayer(escaped).position).toBe(17);
		expect(activePlayer(escaped).credits).toBe(STARTING_CREDITS - FUEL_COST);
		expect(escaped.lastMove?.escape).toBe("paid");
		expect(() => payFuelEscape(escaped)).toThrow();
	});

	it("auto-pays on the third failed roll when affordable", () => {
		const state = rollDiceAndMoveWithDice(trapped(2, 100), dice(1, 2));
		expect(activePlayer(state).status).toEqual({ kind: "active" });
		expect(activePlayer(state).position).toBe(17);
		expect(activePlayer(state).credits).toBe(50);
		expect(state.lastMove?.escape).toBe("auto");
	});

	it("stays trapped with unchanged credits when the third roll cannot pay", () => {
		const rolled = rollDiceAndMoveWithDice(trapped(2, FUEL_COST - 1), dice(1, 2));
		expect(activePlayer(rolled).status).toEqual({ kind: "black-hole", failedRolls: 3 });
		expect(activePlayer(rolled).credits).toBe(FUEL_COST - 1);
		expect(rolled.turnPhase).toEqual({ kind: "black-hole", outcome: "insufficient-funds" });
		const paidAttempt = payFuelEscape(rolled);
		expect(activePlayer(paidAttempt).credits).toBe(FUEL_COST - 1);
		expect(paidAttempt.turnPhase).toEqual({ kind: "black-hole", outcome: "insufficient-funds" });
	});

	it("retries an unaffordable auto-pay on a later failed roll", () => {
		const rolled = rollDiceAndMoveWithDice(trapped(3, FUEL_COST), dice(2, 3));
		expect(activePlayer(rolled).status).toEqual({ kind: "active" });
		expect(activePlayer(rolled).credits).toBe(0);
		expect(activePlayer(rolled).position).toBe(19);
		expect(rolled.lastMove?.escape).toBe("auto");
	});

	it("does not clear a trap or skip a player when ending a trapped turn", () => {
		const rolled = rollDiceAndMoveWithDice(trapped(0), dice(1, 2));
		const next = endTurn(rolled);
		expect(next.currentPlayerIndex).toBe(1);
		expect(next.players[0]?.status).toEqual({ kind: "black-hole", failedRolls: 1 });
	});
});

describe("state validation", () => {
	it("rejects invalid player counts at runtime", () => {
		expect(() => createGame(1 as PlayerCount)).toThrow(RangeError);
		expect(() => createGame(5 as PlayerCount)).toThrow(RangeError);
	});

	it("rejects invalid serializable RNG seeds", () => {
		expect(() => createGame(2, -1)).toThrow(RangeError);
		expect(() => createGame(2, 0x100000000)).toThrow(RangeError);
		expect(() => createGame(2, 1.5)).toThrow(RangeError);
	});

	it("rejects malformed dice and RNG values", () => {
		expect(() => rollDiceAndMoveWithDice(createGame(2), dice(0, 6))).toThrow(RangeError);
		expect(() => rollDiceAndMoveWithDice(createGame(2), dice(3, 3))).not.toThrow();
		expect(() => rollDiceAndMoveWithDice(createGame(2), { ...dice(1, 2), total: 99 })).toThrow(
			RangeError,
		);
		expect(() => rollDiceAndMove(createGame(2), () => 1)).toThrow(RangeError);
		expect(() => rollDiceAndMove(createGame(2), () => Number.NaN)).toThrow(RangeError);
	});

	it("rejects actions out of turn order", () => {
		const game = createGame(2);
		expect(() => endTurn(game)).toThrow();
		expect(() => payFuelEscape(game)).toThrow();
		const rolled = rollDiceAndMoveWithDice(game, dice(1, 2));
		expect(() => rollDiceAndMoveWithDice(rolled, dice(1, 2))).toThrow();
	});

	it("settles immutably rather than mutating the input state", () => {
		const game = at(createGame(2), 26);
		const rolled = rollDiceAndMoveWithDice(game, dice(1, 1));
		expect(game.players[0]?.position).toBe(26);
		expect(game.players[0]?.credits).toBe(STARTING_CREDITS);
		expect(rolled).not.toBe(game);
		expect(rolled.players).not.toBe(game.players);
	});
});
