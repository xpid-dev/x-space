import { describe, expect, it } from "vitest";
import { BOARD, CORNER_INDICES, getSpace } from "./board";
import { createGame, endTurn, payBlackHoleFuel, rollDiceAndMove } from "./game";
import type { GameErrorCode, GamePhase, GameState, PlayerStatus } from "./types";
import { BLACK_HOLE_FUEL_COST, EARTH_GRANT, GameRuleError, STARTING_CREDITS } from "./types";

function roller(...values: number[]): () => number {
	let index = 0;
	return () => {
		const value = values[index];
		index += 1;
		if (value === undefined) throw new Error("Dice sequence exhausted");
		return value;
	};
}

function stateAt(
	position: number,
	options: {
		credits?: number;
		status?: PlayerStatus;
		currentPlayerIndex?: number;
		phase?: GamePhase;
	} = {},
): GameState {
	const state = createGame(2);
	const player = state.players[0];
	if (!player) throw new Error("Missing test player");
	state.players[0] = {
		...player,
		position,
		credits: options.credits ?? player.credits,
		status: options.status ?? { kind: "active" },
	};
	return {
		...state,
		currentPlayerIndex: options.currentPlayerIndex ?? 0,
		phase: options.phase ?? "awaiting-roll",
	};
}

function trapped(turns = 0, credits = STARTING_CREDITS): GameState {
	return stateAt(14, { status: { kind: "black-hole", turns }, credits });
}

function errorCode(action: () => unknown): GameErrorCode {
	try {
		action();
	} catch (error) {
		if (error instanceof GameRuleError) return error.code;
		throw error;
	}
	throw new Error("Expected a game rule error");
}

describe("canonical board", () => {
	it("contains the 28-space ring and invariant corners", () => {
		expect(BOARD).toHaveLength(28);
		expect(BOARD.map((space) => space.index)).toEqual(Array.from({ length: 28 }, (_, i) => i));
		expect(CORNER_INDICES).toEqual([0, 7, 14, 21]);
		expect(BOARD.filter((space) => space.kind === "property")).toHaveLength(16);
		expect(BOARD.filter((space) => space.kind === "galaxy")).toHaveLength(4);
		expect(BOARD.filter((space) => space.kind === "card")).toHaveLength(4);
		expect(getSpace(0).name).toBe("Earth");
		expect(getSpace(27).name).toBe("The Moon");
	});

	it("provides prices and rent tiers for every property and galaxy", () => {
		for (const space of BOARD) {
			if (space.kind === "property") {
				expect(space.price).toBeGreaterThan(0);
				expect(space.rents).toHaveLength(5);
			}
			if (space.kind === "galaxy") {
				expect(space.price).toBeGreaterThan(0);
				expect(space.rents).toEqual([25, 50, 100, 200]);
			}
		}
	});

	it("rejects unknown orbital indices", () => {
		expect(() => getSpace(-1)).toThrow(RangeError);
		expect(() => getSpace(28)).toThrow(RangeError);
	});
});

describe("game setup and turn rotation", () => {
	it.each([2, 3, 4])("creates %i players at Earth with starter resources", (count) => {
		const state = createGame(count);
		expect(state.players).toHaveLength(count);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.round).toBe(1);
		expect(state.phase).toBe("awaiting-roll");
		for (const player of state.players) {
			expect(player.position).toBe(0);
			expect(player.credits).toBe(STARTING_CREDITS);
			expect(player.status).toEqual({ kind: "active" });
		}
	});

	it.each([0, 1, 5])("rejects invalid player count %i", (count) => {
		expect(errorCode(() => createGame(count))).toBe("INVALID_PLAYER_COUNT");
	});

	it.each([
		{ count: 2, order: [0, 1, 0, 1], rounds: [1, 1, 2, 2] },
		{ count: 3, order: [0, 1, 2, 0, 1], rounds: [1, 1, 1, 2, 2] },
		{ count: 4, order: [0, 1, 2, 3, 0], rounds: [1, 1, 1, 1, 2] },
	])("rotates through $count players and wraps the round", ({ count, order, rounds }) => {
		let state = createGame(count);
		for (let turn = 0; turn < order.length; turn += 1) {
			expect(state.currentPlayerIndex).toBe(order[turn]);
			expect(state.round).toBe(rounds[turn]);
			state = endTurn(rollDiceAndMove(state, roller(1, 2)).state);
		}
	});

	it("rotates through trapped seats instead of stranding them", () => {
		let state = trapped(0);
		state.phase = "awaiting-end-turn";
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(1);
		state.phase = "awaiting-end-turn";
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.round).toBe(2);
		expect(state.players[0]?.status).toEqual({ kind: "black-hole", turns: 0 });
	});
});

describe("normal movement and Earth", () => {
	it("moves clockwise without granting Earth when starting there", () => {
		const state = createGame(2);
		const result = rollDiceAndMove(state, roller(2, 3));
		expect(result.dice).toEqual([2, 3]);
		expect(result.total).toBe(5);
		expect(result.state.players[0]?.position).toBe(5);
		expect(result.state.players[0]?.credits).toBe(STARTING_CREDITS);
		expect(result.movement.segments[0]?.path).toEqual([1, 2, 3, 4, 5]);
		expect(result.movement.events).toEqual([]);
	});

	it("pays once when passing Earth on a wrap", () => {
		const result = rollDiceAndMove(stateAt(26), roller(2, 2));
		expect(result.state.players[0]?.position).toBe(2);
		expect(result.state.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(result.movement.segments[0]?.path).toEqual([27, 0, 1, 2]);
		expect(result.movement.events).toEqual([{ kind: "earth", segment: "roll", amount: 200 }]);
	});

	it("pays once when landing exactly on Earth", () => {
		const result = rollDiceAndMove(stateAt(23), roller(2, 3));
		expect(result.state.players[0]?.position).toBe(0);
		expect(result.state.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(result.movement.events.filter((event) => event.kind === "earth")).toHaveLength(1);
	});

	it("does not trigger special spaces passed over during an ordinary roll", () => {
		const result = rollDiceAndMove(createGame(2), roller(6, 6));
		expect(result.state.players[0]?.position).toBe(12);
		expect(result.state.players[0]?.status).toEqual({ kind: "active" });
		expect(result.movement.events).toEqual([]);
	});

	it("does not grant an extra turn for ordinary doubles", () => {
		const result = rollDiceAndMove(createGame(2), roller(3, 3));
		expect(result.doubles).toBe(true);
		expect(result.state.phase).toBe("awaiting-end-turn");
		expect(endTurn(result.state).currentPlayerIndex).toBe(1);
	});

	it("does not mutate the input state", () => {
		const state = createGame(2);
		const before = JSON.stringify(state);
		const result = rollDiceAndMove(state, roller(1, 2));
		expect(JSON.stringify(state)).toBe(before);
		expect(result.state).not.toBe(state);
		expect(result.state.players[0]).not.toBe(state.players[0]);
	});
});

describe("wormholes", () => {
	it("warps Alpha to Beta without chaining or granting Earth", () => {
		const result = rollDiceAndMove(createGame(2), roller(3, 4));
		expect(result.state.players[0]?.position).toBe(21);
		expect(result.state.players[0]?.credits).toBe(STARTING_CREDITS);
		expect(result.movement.segments.map((segment) => segment.kind)).toEqual(["roll", "warp"]);
		expect(result.movement.events).toContainEqual({ kind: "wormhole", from: 7, to: 21 });
		expect(result.movement.events.filter((event) => event.kind === "earth")).toHaveLength(0);
	});

	it("warps Beta to Alpha, crosses Earth once, and pays the grant", () => {
		const result = rollDiceAndMove(stateAt(19), roller(1, 1));
		expect(result.state.players[0]?.position).toBe(7);
		expect(result.state.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(result.movement.segments[1]?.path).toEqual([
			22, 23, 24, 25, 26, 27, 0, 1, 2, 3, 4, 5, 6, 7,
		]);
		expect(result.movement.events).toContainEqual({ kind: "earth", segment: "warp", amount: 200 });
		expect(result.movement.events.filter((event) => event.kind === "earth")).toHaveLength(1);
	});

	it("preserves an Earth event on the normal segment before an Alpha warp", () => {
		const result = rollDiceAndMove(stateAt(23), roller(6, 6));
		expect(result.state.players[0]?.position).toBe(21);
		expect(result.state.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(result.movement.events).toContainEqual({ kind: "earth", segment: "roll", amount: 200 });
		expect(result.movement.events.filter((event) => event.kind === "earth")).toHaveLength(1);
	});
});

describe("Black Hole capture and escape", () => {
	it("traps a player who lands on the Black Hole", () => {
		const result = rollDiceAndMove(stateAt(8), roller(3, 3));
		expect(result.state.players[0]?.position).toBe(14);
		expect(result.state.players[0]?.status).toEqual({ kind: "black-hole", turns: 0 });
		expect(result.movement.events).toContainEqual({ kind: "black-hole", position: 14 });
		expect(result.state.phase).toBe("awaiting-end-turn");
	});

	it("holds and increments the trap counter on a failed roll", () => {
		const result = rollDiceAndMove(trapped(0), roller(2, 3));
		expect(result.state.players[0]?.position).toBe(14);
		expect(result.state.players[0]?.status).toEqual({ kind: "black-hole", turns: 1 });
		expect(result.state.players[0]?.credits).toBe(STARTING_CREDITS);
		expect(result.movement.events).toEqual([{ kind: "hold", position: 14, turns: 1 }]);
	});

	it("releases and moves on doubles without charging fuel", () => {
		const result = rollDiceAndMove(trapped(1), roller(3, 3));
		expect(result.state.players[0]?.position).toBe(20);
		expect(result.state.players[0]?.status).toEqual({ kind: "active" });
		expect(result.state.players[0]?.credits).toBe(STARTING_CREDITS);
		expect(result.movement.events).toContainEqual({ kind: "release", reason: "doubles" });
	});

	it("pays manual fuel before a normal roll", () => {
		const paid = payBlackHoleFuel(trapped(1));
		expect(paid.players[0]?.credits).toBe(STARTING_CREDITS - BLACK_HOLE_FUEL_COST);
		expect(paid.players[0]?.status).toEqual({ kind: "active" });
		expect(paid.phase).toBe("awaiting-roll");
		const result = rollDiceAndMove(paid, roller(1, 2));
		expect(result.state.players[0]?.position).toBe(17);
		expect(result.state.players[0]?.credits).toBe(STARTING_CREDITS - BLACK_HOLE_FUEL_COST);
	});

	it("auto-pays once and moves on the third failed roll", () => {
		const result = rollDiceAndMove(trapped(2), roller(2, 3));
		expect(result.state.players[0]?.credits).toBe(STARTING_CREDITS - BLACK_HOLE_FUEL_COST);
		expect(result.state.players[0]?.position).toBe(19);
		expect(result.state.players[0]?.status).toEqual({ kind: "active" });
		expect(result.movement.events).toEqual([
			{ kind: "fuel", amount: 50 },
			{ kind: "release", reason: "automatic" },
		]);
	});

	it("resolves an unaffordable automatic attempt without charging or retrying in-place", () => {
		const manual = trapped(1, BLACK_HOLE_FUEL_COST - 1);
		const before = JSON.stringify(manual);
		expect(errorCode(() => payBlackHoleFuel(manual))).toBe("INSUFFICIENT_FUEL");
		expect(JSON.stringify(manual)).toBe(before);

		const automatic = trapped(2, 0);
		const automaticBefore = JSON.stringify(automatic);
		const result = rollDiceAndMove(automatic, roller(2, 3));
		expect(JSON.stringify(automatic)).toBe(automaticBefore);
		expect(result.state.phase).toBe("awaiting-end-turn");
		expect(result.state.players[0]?.credits).toBe(0);
		expect(result.state.players[0]?.status).toEqual({ kind: "black-hole", turns: 3 });
		expect(result.movement.events).toEqual([
			{ kind: "fuel-insufficient", required: 50, available: 0 },
			{ kind: "hold", position: 14, turns: 3 },
		]);
		const handedOff = endTurn(result.state);
		expect(handedOff.currentPlayerIndex).toBe(1);
		expect(handedOff.phase).toBe("awaiting-roll");

		// A later turn cycle must not manufacture a fourth escape attempt.
		const otherTurn = endTurn(rollDiceAndMove(handedOff, roller(1, 2)).state);
		const later = rollDiceAndMove(otherTurn, roller(2, 3));
		expect(later.state.players[0]?.status).toEqual({ kind: "black-hole", turns: 3 });
		expect(later.state.players[0]?.credits).toBe(0);
		expect(later.movement.events).toEqual([
			{ kind: "fuel-insufficient", required: 50, available: 0 },
			{ kind: "hold", position: 14, turns: 3 },
		]);

		const doublesEscape = rollDiceAndMove(automatic, roller(3, 3));
		expect(doublesEscape.state.players[0]?.position).toBe(20);
		expect(doublesEscape.state.players[0]?.credits).toBe(0);
	});
});

describe("transition guards and dice validation", () => {
	it("rejects invalid dice without changing state", () => {
		for (const value of [0, 7, 1.5]) {
			const state = createGame(2);
			const before = JSON.stringify(state);
			expect(errorCode(() => rollDiceAndMove(state, roller(value, 2)))).toBe("INVALID_DICE");
			expect(JSON.stringify(state)).toBe(before);
		}
	});

	it("rejects invalid mission seats and current indices without mutation", () => {
		const valid = { ...createGame(2), phase: "awaiting-end-turn" as const };
		const invalidStates = [
			{ ...valid, players: valid.players.slice(0, 1) },
			{ ...valid, players: [...valid.players, ...valid.players, ...valid.players.slice(0, 1)] },
			{ ...valid, currentPlayerIndex: -2 },
			{ ...valid, currentPlayerIndex: 2 },
			{ ...valid, currentPlayerIndex: 1.5 },
		];
		for (const state of invalidStates) {
			const before = JSON.stringify(state);
			expect(errorCode(() => endTurn(state))).toBe("INVALID_STATE");
			expect(JSON.stringify(state)).toBe(before);
		}
		const invalidRoll = { ...createGame(2), currentPlayerIndex: -2 };
		let rolls = 0;
		expect(
			errorCode(() =>
				rollDiceAndMove(invalidRoll, () => {
					rolls += 1;
					return 1;
				}),
			),
		).toBe("INVALID_STATE");
		expect(rolls).toBe(0);
	});

	it("enforces roll and end-turn phases", () => {
		const rolled = rollDiceAndMove(createGame(2), roller(1, 2)).state;
		expect(errorCode(() => rollDiceAndMove(rolled, roller(1, 2)))).toBe("INVALID_PHASE");
		expect(errorCode(() => endTurn(createGame(2)))).toBe("INVALID_PHASE");
		expect(errorCode(() => payBlackHoleFuel(createGame(2)))).toBe("NOT_TRAPPED");
		expect(errorCode(() => payBlackHoleFuel({ ...trapped(), phase: "awaiting-end-turn" }))).toBe(
			"INVALID_PHASE",
		);
	});
});
