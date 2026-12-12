import { describe, expect, it } from "vitest";
import {
	BLACK_HOLE_FUEL_COST,
	BOARD,
	BOARD_SIZE,
	getPropertiesInGroup,
	PROPERTY_GROUPS,
} from "./board";
import {
	createGame,
	type DiceRandom,
	endTurn,
	getActivePlayer,
	isDoubles,
	type PlayerCount,
	payBlackHoleFuel,
	rollDice,
	rollDiceAndMove,
} from "./game";
import type { DiceRoll, GameState } from "./types";

function makeRandom(rolls: readonly DiceRoll[]): DiceRandom {
	const values = rolls.flatMap(([first, second]) => [(first - 0.5) / 6, (second - 0.5) / 6]);
	let index = 0;
	return () => values[index++] ?? 0;
}

function roll(state: GameState, first: number, second: number): GameState {
	return rollDiceAndMove(state, makeRandom([[first, second]]));
}

function placeActive(state: GameState, position: number): GameState {
	const players = state.players.map((player, index) =>
		index === state.currentPlayerIndex ? { ...player, position } : { ...player },
	);
	return { ...state, players };
}

function trapActive(state: GameState, blackHoleTurns = 0): GameState {
	const players = state.players.map((player, index) =>
		index === state.currentPlayerIndex
			? { ...player, position: 14, inBlackHole: true, blackHoleTurns }
			: { ...player },
	);
	return { ...state, players };
}

describe("board data", () => {
	it("defines exactly 28 spaces with unique indices and perimeter coordinates", () => {
		expect(BOARD).toHaveLength(BOARD_SIZE);
		expect(BOARD.map((space) => space.index)).toEqual(
			Array.from({ length: BOARD_SIZE }, (_, index) => index),
		);

		const coordinates = BOARD.map((space) => `${space.row},${space.col}`);
		expect(new Set(coordinates).size).toBe(BOARD_SIZE);
		for (const space of BOARD) {
			expect(space.row === 0 || space.row === 7 || space.col === 0 || space.col === 7).toBe(true);
			expect(space.row).toBeGreaterThanOrEqual(0);
			expect(space.row).toBeLessThanOrEqual(7);
			expect(space.col).toBeGreaterThanOrEqual(0);
			expect(space.col).toBeLessThanOrEqual(7);
		}
	});

	it("places the four corner mechanics at the documented indices", () => {
		expect(BOARD[0]?.name).toBe("Earth");
		expect(BOARD[7]?.name).toBe("Wormhole Alpha");
		expect(BOARD[14]?.name).toBe("Black Hole");
		expect(BOARD[21]?.name).toBe("Wormhole Beta");
		expect(BOARD[27]?.name).toBe("The Moon");
		expect(BOARD[7]).toMatchObject({ kind: "corner", warpTo: 21 });
		expect(BOARD[21]).toMatchObject({ kind: "corner", warpTo: 7 });
	});

	it("has eight two-property groups, four galaxies, and four card spaces", () => {
		expect(BOARD.filter((space) => space.kind === "property")).toHaveLength(16);
		expect(BOARD.filter((space) => space.kind === "galaxy")).toHaveLength(4);
		expect(BOARD.filter((space) => space.kind === "card")).toHaveLength(4);
		expect(BOARD.filter((space) => space.kind === "corner")).toHaveLength(4);

		for (const group of PROPERTY_GROUPS) {
			expect(getPropertiesInGroup(group.id)).toHaveLength(2);
		}
	});

	it("provides ascending price and rent tiers for every property", () => {
		for (const space of BOARD) {
			if (space.kind !== "property") continue;
			expect(space.price).toBeGreaterThan(0);
			expect(space.upgradeCost).toBeGreaterThan(0);
			for (let index = 1; index < space.rentTiers.length; index += 1) {
				expect(space.rentTiers[index]).toBeGreaterThan(space.rentTiers[index - 1] ?? 0);
			}
		}
	});
});

describe("createGame", () => {
	it.each<PlayerCount>([2, 3, 4])(
		"initializes %i players on Earth with a Mission Grant bankroll",
		(playerCount) => {
			const state = createGame(playerCount);
			expect(state.players).toHaveLength(playerCount);
			expect(state.players.map((player) => player.id)).toEqual(
				Array.from({ length: playerCount }, (_, index) => index),
			);
			for (const player of state.players) {
				expect(player.position).toBe(0);
				expect(player.credits).toBe(1500);
				expect(player.inBlackHole).toBe(false);
				expect(player.blackHoleTurns).toBe(0);
				expect(player.bankrupt).toBe(false);
			}
			expect(state.currentPlayerIndex).toBe(0);
			expect(state.turn).toBe(1);
			expect(state.round).toBe(1);
			expect(state.phase).toBe("awaiting-roll");
			expect(state.status).toBe("playing");
			expect(state.lastRoll).toBeNull();
			expect(state.log[0]?.message).toContain("Vega");
		},
	);

	it.each([1, 5, 0, -2, 2.5])("rejects unsupported player count %s", (count) => {
		expect(() => createGame(count as PlayerCount)).toThrow(RangeError);
	});
});

describe("dice", () => {
	it("maps random values onto 1–6 and detects doubles", () => {
		expect(rollDice(makeRandom([[1, 6]]))).toEqual([1, 6]);
		expect(rollDice(() => 0)).toEqual([1, 1]);
		expect(rollDice(() => 0.999999)).toEqual([6, 6]);
		expect(isDoubles([3, 3])).toBe(true);
		expect(isDoubles([3, 4])).toBe(false);
	});
});

describe("turn rotation", () => {
	it.each<PlayerCount>([2, 3, 4])("rotates through all %i players and wraps rounds", (count) => {
		let state = createGame(count);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.turn).toBe(1);
		expect(state.round).toBe(1);

		for (let step = 1; step <= count; step += 1) {
			state = endTurn(state);
			expect(state.currentPlayerIndex).toBe(step % count);
			expect(state.turn).toBe(step + 1);
			expect(state.round).toBe(step === count ? 2 : 1);
		}
	});

	it("skips bankrupt players when selecting the next active player", () => {
		const base = createGame(3);
		const players = base.players.map((player, index) =>
			index === 1 ? { ...player, bankrupt: true } : { ...player },
		);
		const state = endTurn({ ...base, players });
		expect(state.currentPlayerIndex).toBe(2);
		expect(state.turn).toBe(2);
	});

	it("resets the phase to awaiting-roll while preserving the previous roll", () => {
		let state = roll(createGame(2), 3, 4);
		expect(state.phase).toBe("awaiting-end");
		state = endTurn(state);
		expect(state.phase).toBe("awaiting-roll");
		expect(state.lastRoll).toEqual([3, 4]);
	});
});

describe("movement", () => {
	it("advances the active player clockwise by the dice total", () => {
		const state = roll(createGame(2), 1, 2);
		expect(getActivePlayer(state).position).toBe(3);
		expect(getActivePlayer(state).credits).toBe(1500);
		expect(state.lastRoll).toEqual([1, 2]);
		expect(state.phase).toBe("awaiting-purchase");
	});

	it("wraps from space 26 to 2 and awards the Earth Mission Grant", () => {
		const base = placeActive(createGame(2), 26);
		const state = roll(base, 1, 3);
		const player = getActivePlayer(state);
		expect(player.position).toBe(2);
		expect(player.credits).toBe(1700);
		expect(state.log.some((entry) => entry.kind === "grant")).toBe(true);
	});

	it("awards the Mission Grant once when landing exactly on Earth", () => {
		const base = placeActive(createGame(2), 25);
		const state = roll(base, 1, 2);
		expect(getActivePlayer(state).position).toBe(0);
		expect(getActivePlayer(state).credits).toBe(1700);
		expect(state.log.filter((entry) => entry.kind === "grant")).toHaveLength(1);
	});

	it("does not award a grant for a normal move that never wraps Earth", () => {
		const base = placeActive(createGame(2), 8);
		const state = roll(base, 2, 2);
		expect(getActivePlayer(state).position).toBe(12);
		expect(getActivePlayer(state).credits).toBe(1500);
	});

	it("does not mutate the input state", () => {
		const base = createGame(2);
		const snapshot = structuredClone(base);
		const next = roll(base, 5, 5);
		expect(base).toEqual(snapshot);
		expect(next).not.toBe(base);
		expect(next.players[0]).not.toBe(base.players[0]);
	});

	it("ignores a roll while the turn is awaiting an end-turn action", () => {
		const first = roll(createGame(2), 1, 2);
		expect(rollDiceAndMove(first, makeRandom([[6, 6]]))).toBe(first);
	});
});

describe("wormholes", () => {
	it("warps Wormhole Alpha forward 14 spaces to Wormhole Beta", () => {
		const base = placeActive(createGame(2), 5);
		const state = roll(base, 1, 1);
		const player = getActivePlayer(state);
		expect(player.position).toBe(21);
		expect(player.credits).toBe(1500);
		expect(state.log.some((entry) => entry.kind === "warp")).toBe(true);
	});

	it("warps Wormhole Beta forward 14 spaces to Alpha, passes Earth, and pays 200", () => {
		const base = placeActive(createGame(2), 19);
		const state = roll(base, 1, 1);
		const player = getActivePlayer(state);
		expect(player.position).toBe(7);
		expect(player.credits).toBe(1700);
		expect(state.log.filter((entry) => entry.kind === "grant")).toHaveLength(1);
	});

	it("does not chain a second warp after arriving at the opposite wormhole", () => {
		const state = roll(createGame(2), 3, 4);
		expect(getActivePlayer(state).position).toBe(21);
		expect(state.log.filter((entry) => entry.kind === "warp")).toHaveLength(1);
	});
});

describe("Black Hole", () => {
	it("traps a player landing on space 14", () => {
		const base = placeActive(createGame(2), 12);
		const state = roll(base, 1, 1);
		const player = getActivePlayer(state);
		expect(player.position).toBe(14);
		expect(player.inBlackHole).toBe(true);
		expect(player.blackHoleTurns).toBe(0);
		expect(state.phase).toBe("awaiting-end");
	});

	it("keeps a trapped player in place on a non-double and counts the failed attempt", () => {
		const base = trapActive(createGame(2));
		const state = roll(base, 2, 3);
		const player = getActivePlayer(state);
		expect(player.position).toBe(14);
		expect(player.inBlackHole).toBe(true);
		expect(player.blackHoleTurns).toBe(1);
		expect(player.credits).toBe(1500);
	});

	it("frees a trapped player with doubles and moves them by the roll", () => {
		const base = trapActive(createGame(2));
		const state = roll(base, 3, 3);
		const player = getActivePlayer(state);
		expect(player.position).toBe(20);
		expect(player.inBlackHole).toBe(false);
		expect(player.blackHoleTurns).toBe(0);
		expect(player.credits).toBe(1500);
	});

	it("auto-pays the fuel bill after the third failed escape attempt", () => {
		const base = trapActive(createGame(2), 2);
		const state = roll(base, 1, 2);
		const player = getActivePlayer(state);
		expect(player.inBlackHole).toBe(false);
		expect(player.blackHoleTurns).toBe(0);
		expect(player.position).toBe(14);
		expect(player.credits).toBe(1500 - BLACK_HOLE_FUEL_COST);
	});

	it("does not charge fuel when doubles arrive on the third trapped turn", () => {
		const base = trapActive(createGame(2), 2);
		const state = roll(base, 4, 4);
		const player = getActivePlayer(state);
		expect(player.inBlackHole).toBe(false);
		expect(player.position).toBe(22);
		expect(player.credits).toBe(1500);
	});

	it("lets a player pay fuel to escape without moving", () => {
		const base = trapActive(createGame(2));
		const state = payBlackHoleFuel(base);
		const player = getActivePlayer(state);
		expect(player.inBlackHole).toBe(false);
		expect(player.blackHoleTurns).toBe(0);
		expect(player.position).toBe(14);
		expect(player.credits).toBe(1500 - BLACK_HOLE_FUEL_COST);
		expect(state.turn).toBe(base.turn);
	});

	it("clamps the fuel payment at zero credits instead of going negative", () => {
		const base = trapActive(createGame(2));
		const players = base.players.map((player, index) =>
			index === 0 ? { ...player, credits: 20 } : { ...player },
		);
		const state = payBlackHoleFuel({ ...base, players });
		expect(getActivePlayer(state).credits).toBe(0);
		expect(getActivePlayer(state).inBlackHole).toBe(false);
	});

	it("does nothing when the active player is not trapped", () => {
		const base = createGame(2);
		expect(payBlackHoleFuel(base)).toBe(base);
	});
});
