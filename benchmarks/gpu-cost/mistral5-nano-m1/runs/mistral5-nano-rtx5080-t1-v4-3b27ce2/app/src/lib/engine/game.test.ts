import { describe, expect, it } from "vitest";
import { BOARD, getSpace } from "./board";
import {
	createGame,
	endTurn,
	getActivePlayer,
	isDoubles,
	payBlackHoleEscape,
	rollDiceAndMove,
	totalDice,
} from "./game";
import {
	BLACK_HOLE_FUEL_COST,
	type BlackHoleState,
	type DieValue,
	EARTH_GRANT,
	GameActionError,
	type GameState,
	STARTING_CREDITS,
} from "./types";

function scenario(
	position: number,
	credits = STARTING_CREDITS,
	blackHole: BlackHoleState = { status: "free" },
): GameState {
	const game = createGame(2);
	return {
		...game,
		players: game.players.map((player, index) =>
			index === 0 ? { ...player, position, credits, blackHole } : player,
		),
	};
}

function roll(state: GameState, dieA: DieValue, dieB: DieValue): GameState {
	return rollDiceAndMove(state, [dieA, dieB]);
}

describe("board definition", () => {
	it("contains the canonical 28-space ring and corners", () => {
		expect(BOARD).toHaveLength(28);
		expect(BOARD.map((space) => space.index)).toEqual(
			Array.from({ length: 28 }, (_, index) => index),
		);
		expect(getSpace(0).name).toBe("Earth");
		expect(getSpace(7).name).toBe("Wormhole Alpha");
		expect(getSpace(14).name).toBe("Black Hole");
		expect(getSpace(21).name).toBe("Wormhole Beta");
		expect(getSpace(27).name).toBe("The Moon");
		expect(() => getSpace(-1)).toThrow(RangeError);
		expect(() => getSpace(28)).toThrow(RangeError);
	});

	it("provides property prices and five rent tiers", () => {
		const mercury = getSpace(1);
		expect(mercury.kind).toBe("property");
		if (mercury.kind === "property") {
			expect(mercury.price).toBe(120);
			expect(mercury.rents).toHaveLength(5);
		}
	});
});

describe("game setup and turn lifecycle", () => {
	it.each([2, 3, 4] as const)("creates %i players at Earth with starting credits", (count) => {
		const game = createGame(count);
		expect(game.players).toHaveLength(count);
		expect(game.players.every((player) => player.position === 0)).toBe(true);
		expect(game.players.every((player) => player.credits === STARTING_CREDITS)).toBe(true);
		expect(game.phase).toBe("awaiting-roll");
	});

	it("rotates through 2, 3, and 4 player fleets exactly once per endTurn", () => {
		for (const count of [2, 3, 4] as const) {
			let game = createGame(count);
			for (let turn = 0; turn < count; turn += 1) {
				game = roll(game, 1, 2);
				game = endTurn(game);
				expect(game.currentPlayerIndex).toBe((turn + 1) % count);
				expect(game.lastRoll).toBeNull();
				expect(game.lastMove).toBeNull();
			}
			expect(game.currentPlayerIndex).toBe(0);
		}
	});

	it("rejects invalid player counts and out-of-order actions", () => {
		expect(() => createGame(1 as 2)).toThrow(GameActionError);
		const game = createGame(2);
		expect(() => endTurn(game)).toThrowError(expect.objectContaining({ code: "invalid-phase" }));
		const rolled = roll(game, 1, 2);
		expect(() => roll(rolled, 1, 2)).toThrowError(
			expect.objectContaining({ code: "invalid-phase" }),
		);
		const ended = endTurn(rolled);
		expect(() => endTurn(ended)).toThrowError(expect.objectContaining({ code: "invalid-phase" }));
	});

	it("derives dice totals and doubles from the validated pair", () => {
		const game = roll(createGame(2), 3, 4);
		expect(game.lastRoll).toEqual({ dieA: 3, dieB: 4 });
		expect(game.lastRoll && totalDice(game.lastRoll)).toBe(7);
		expect(game.lastRoll && isDoubles(game.lastRoll)).toBe(false);
		expect(isDoubles({ dieA: 4, dieB: 4 })).toBe(true);
	});

	it("uses an injected dice roller without implicit randomness", () => {
		let calls = 0;
		const game = rollDiceAndMove(createGame(2), () => {
			calls += 1;
			return [3, 4];
		});
		expect(calls).toBe(1);
		expect(getActivePlayer(game).position).toBe(21);
		expect(game.lastMove?.warp).toBe("alpha");
	});
});

describe("ordinary movement and Earth grants", () => {
	it("wraps from 26 to 2 and awards Earth exactly once when passing", () => {
		const game = roll(scenario(26), 2, 2);
		const player = getActivePlayer(game);
		expect(player.position).toBe(2);
		expect(player.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(game.lastMove?.path).toEqual([27, 0, 1, 2]);
		expect(game.lastMove?.earthGrants).toBe(1);
	});

	it("awards Earth when landing directly on it", () => {
		const game = roll(scenario(26), 1, 1);
		expect(getActivePlayer(game).position).toBe(0);
		expect(getActivePlayer(game).credits).toBe(STARTING_CREDITS + EARTH_GRANT);
	});

	it("does not mutate the input state", () => {
		const original = scenario(26);
		const snapshot = JSON.stringify(original);
		const moved = roll(original, 2, 2);
		expect(JSON.stringify(original)).toBe(snapshot);
		expect(moved).not.toBe(original);
		expect(moved.players[0]).not.toBe(original.players[0]);
	});
});

describe("wormholes", () => {
	it("warps Alpha from 7 to 21 without an extra Earth grant", () => {
		const game = roll(scenario(5), 1, 1);
		expect(getActivePlayer(game).position).toBe(21);
		expect(getActivePlayer(game).credits).toBe(STARTING_CREDITS);
		expect(game.lastMove?.warp).toBe("alpha");
		expect(game.lastMove?.path).toEqual([6, 7]);
	});

	it("warps Beta from 21 to 7, pays Earth once, and does not chain back", () => {
		const game = roll(scenario(19), 1, 1);
		expect(getActivePlayer(game).position).toBe(7);
		expect(getActivePlayer(game).credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(game.lastMove?.warp).toBe("beta");
		expect(game.lastMove?.earthGrants).toBe(1);
	});

	it("pays for an ordinary approach to Alpha that crosses Earth, but not again on warp", () => {
		const game = roll(scenario(23), 6, 6);
		expect(getActivePlayer(game).position).toBe(21);
		expect(getActivePlayer(game).credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(game.lastMove?.warp).toBe("alpha");
		expect(game.lastMove?.earthGrants).toBe(1);
	});
});

describe("Black Hole transitions", () => {
	it("traps on landing with zero elapsed trapped turns", () => {
		const game = roll(scenario(12), 1, 1);
		expect(getActivePlayer(game).position).toBe(14);
		expect(getActivePlayer(game).blackHole).toEqual({ status: "trapped", turns: 0 });
		expect(game.lastMove?.captured).toBe(true);
	});

	it("releases on doubles and moves normally", () => {
		const game = roll(scenario(14, STARTING_CREDITS, { status: "trapped", turns: 1 }), 2, 2);
		expect(getActivePlayer(game).position).toBe(18);
		expect(getActivePlayer(game).blackHole).toEqual({ status: "free" });
		expect(game.lastMove?.escaped).toBe(true);
		expect(game.lastMove?.blocked).toBe(false);
	});

	it("keeps a non-double trapped turn in place and increments the counter", () => {
		const game = roll(scenario(14, STARTING_CREDITS, { status: "trapped", turns: 0 }), 1, 2);
		expect(getActivePlayer(game).position).toBe(14);
		expect(getActivePlayer(game).blackHole).toEqual({ status: "trapped", turns: 1 });
		expect(game.lastMove?.blocked).toBe(true);
		expect(game.phase).toBe("awaiting-end-turn");
	});

	it("supports explicit paid escape with movement and fuel deduction", () => {
		const game = payBlackHoleEscape(
			scenario(14, STARTING_CREDITS, { status: "trapped", turns: 2 }),
			[1, 2],
		);
		expect(getActivePlayer(game).position).toBe(17);
		expect(getActivePlayer(game).credits).toBe(STARTING_CREDITS - BLACK_HOLE_FUEL_COST);
		expect(getActivePlayer(game).blackHole).toEqual({ status: "free" });
		expect(game.lastMove?.escaped).toBe(true);
	});

	it("rejects unaffordable paid escape without any mutation", () => {
		const original = scenario(14, BLACK_HOLE_FUEL_COST - 1, { status: "trapped", turns: 2 });
		const snapshot = JSON.stringify(original);
		expect(() => payBlackHoleEscape(original, [1, 2])).toThrowError(
			expect.objectContaining({ code: "insufficient-fuel" }),
		);
		expect(JSON.stringify(original)).toBe(snapshot);
	});

	it("auto-pays and escapes on the third trapped turn when affordable", () => {
		const game = roll(scenario(14, STARTING_CREDITS, { status: "trapped", turns: 2 }), 1, 2);
		expect(getActivePlayer(game).position).toBe(17);
		expect(getActivePlayer(game).credits).toBe(STARTING_CREDITS - BLACK_HOLE_FUEL_COST);
		expect(getActivePlayer(game).blackHole).toEqual({ status: "free" });
	});

	it("leaves an unaffordable third-turn escape trapped and never goes negative", () => {
		let game = roll(scenario(14, BLACK_HOLE_FUEL_COST - 1, { status: "trapped", turns: 2 }), 1, 2);
		expect(getActivePlayer(game).credits).toBe(BLACK_HOLE_FUEL_COST - 1);
		expect(getActivePlayer(game).position).toBe(14);
		expect(getActivePlayer(game).blackHole).toEqual({ status: "trapped", turns: 3 });
		game = endTurn(game);
		game = roll(game, 1, 2);
		game = endTurn(game);
		game = roll(game, 1, 2);
		expect(getActivePlayer(game).credits).toBe(BLACK_HOLE_FUEL_COST - 1);
		expect(getActivePlayer(game).blackHole.status).toBe("trapped");
	});

	it("uses the same warp and payout path for paid escape", () => {
		const game = payBlackHoleEscape(
			scenario(14, STARTING_CREDITS, { status: "trapped", turns: 1 }),
			[3, 4],
		);
		expect(getActivePlayer(game).position).toBe(7);
		expect(getActivePlayer(game).credits).toBe(
			STARTING_CREDITS - BLACK_HOLE_FUEL_COST + EARTH_GRANT,
		);
		expect(game.lastMove?.warp).toBe("beta");
	});

	it("rejects paid escape while free", () => {
		expect(() => payBlackHoleEscape(createGame(2), [1, 2])).toThrowError(
			expect.objectContaining({ code: "not-trapped" }),
		);
	});
});

describe("dice validation", () => {
	it("rejects out-of-range dice", () => {
		expect(() => rollDiceAndMove(createGame(2), [0, 2])).toThrow(
			expect.objectContaining({ code: "invalid-dice" }),
		);
		expect(() => rollDiceAndMove(createGame(2), [2, 7])).toThrow(
			expect.objectContaining({ code: "invalid-dice" }),
		);
	});
});
