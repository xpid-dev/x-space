import { describe, expect, it } from "vitest";
import {
	BLACKHOLE_INDEX,
	BOARD,
	BOARD_SIZE,
	EARTH_GRANT,
	EARTH_INDEX,
	STARTING_CREDITS,
	spaceAt,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
} from "./board";
import { createGame, endTurn, escapeBlackHole, rollDiceAndMove } from "./game";
import type { DieValue, GameState, Rng } from "./types";

type DiceScript = readonly (readonly [DieValue, DieValue])[];

/**
 * Deterministic RNG yielding exactly the requested dice sequence.
 * Each `rollDiceAndMove` consumes two draws: die = 1 + floor(r * 6).
 */
function diceRng(script: DiceScript): Rng {
	const queue: number[] = [];
	for (const [a, b] of script) {
		queue.push((a - 0.5) / 6, (b - 0.5) / 6);
	}
	let cursor = 0;
	return () => {
		const value = queue[cursor];
		if (value === undefined) {
			throw new Error("scripted rng exhausted: engine consumed more rolls than planned");
		}
		cursor += 1;
		return value;
	};
}

/** Fixture helper: park a player on a specific tile before rolling. */
function park(state: GameState, playerIndex: number, pos: number): GameState {
	const player = state.players[playerIndex];
	if (!player) throw new Error(`no player ${playerIndex}`);
	player.pos = pos;
	return state;
}

/** Fixture helper: hand the turn to a specific player without rolling. */
function seat(state: GameState, playerIndex: number): GameState {
	state.currentPlayerIndex = playerIndex;
	return state;
}

function roll(state: GameState, script: DiceScript): GameState {
	return rollDiceAndMove(state, diceRng(script));
}

describe("createGame", () => {
	it.each([2, 3, 4])("initializes %i players at Earth with starting credits", (count) => {
		const state = createGame(count);
		expect(state.players).toHaveLength(count);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.turn).toBe(1);
		expect(state.phase).toBe("await-roll");
		expect(state.dice).toBeNull();
		expect(state.events).toEqual([]);
		for (const [id, player] of state.players.entries()) {
			expect(player.id).toBe(id);
			expect(player.pos).toBe(EARTH_INDEX);
			expect(player.credits).toBe(STARTING_CREDITS);
			expect(player.inBlackHole).toBe(false);
			expect(player.blackHoleTurns).toBe(0);
			expect(player.hull).toBe(id);
		}
	});

	it.each([0, 1, 5, -2, 2.5, Number.NaN])("rejects invalid playerCount %s", (count) => {
		expect(() => createGame(count)).toThrow(RangeError);
	});

	it("assigns distinct callsigns and hulls", () => {
		const state = createGame(4);
		const names = state.players.map((p) => p.name);
		expect(new Set(names).size).toBe(4);
	});
});

describe("board configuration", () => {
	it("defines the 28-space clockwise ring with corners at 0/7/14/21", () => {
		expect(BOARD).toHaveLength(BOARD_SIZE);
		expect(spaceAt(0).kind).toBe("earth");
		expect(spaceAt(WORMHOLE_ALPHA_INDEX).kind).toBe("wormhole");
		expect(spaceAt(BLACKHOLE_INDEX).kind).toBe("blackhole");
		expect(spaceAt(WORMHOLE_BETA_INDEX).kind).toBe("wormhole");
		expect(BOARD.every((space, index) => space.index === index)).toBe(true);
	});

	it("carries the documented property groups and special spaces", () => {
		const kinds = BOARD.map((space) => space.kind);
		expect(kinds.filter((kind) => kind === "property")).toHaveLength(16);
		expect(kinds.filter((kind) => kind === "galaxy")).toHaveLength(4);
		expect(kinds.filter((kind) => kind === "anomaly")).toHaveLength(2);
		expect(kinds.filter((kind) => kind === "subspace")).toHaveLength(2);
		expect(spaceAt(27).name).toBe("The Moon");
		expect(spaceAt(27).sector).toBe("home-orbit");
		expect(spaceAt(26).sector).toBe("home-orbit");
	});

	it("populates prices and rent tiers for data completeness", () => {
		for (const space of BOARD) {
			expect(space.price).toBeGreaterThanOrEqual(0);
			expect(space.rentTiers).toHaveLength(4);
			if (space.kind === "property") expect(space.price).toBeGreaterThan(0);
		}
	});

	it("rejects out-of-range indices", () => {
		expect(() => spaceAt(BOARD_SIZE)).toThrow(RangeError);
		expect(() => spaceAt(-1)).toThrow(RangeError);
	});
});

describe("basic movement", () => {
	it("advances the active player clockwise and settles the turn", () => {
		const state = roll(createGame(2), [[1, 2]]);
		expect(state.players[0]?.pos).toBe(3);
		expect(state.dice).toEqual([1, 2]);
		expect(state.phase).toBe("await-end");
		expect(state.events.some((event) => event.type === "moved")).toBe(true);
		expect(state.players[0]?.credits).toBe(STARTING_CREDITS);
	});

	it("records the tile-by-tile flight path including wrap tiles", () => {
		const state = roll(park(createGame(2), 0, 25), [[2, 2]]);
		const moved = state.events.find((event) => event.type === "moved");
		expect(moved).toMatchObject({ from: 25, to: 1 });
		expect(moved && "path" in moved ? moved.path : []).toEqual([26, 27, 0, 1]);
	});

	it("never mutates the input state (pure transition)", () => {
		const state = createGame(2);
		const snapshot = structuredClone(state);
		const next = roll(state, [[3, 3]]);
		expect(state).toEqual(snapshot);
		expect(next).not.toEqual(snapshot);
		expect(next.players[0]?.pos).toBe(6);
	});

	it("caps a single roll at 12 tiles", () => {
		const state = roll(createGame(2), [[6, 6]]);
		expect(state.players[0]?.pos).toBe(12);
	});

	it("throws when rolling outside the await-roll phase", () => {
		const state = roll(createGame(2), [[1, 1]]);
		expect(() => rollDiceAndMove(state, diceRng([[1, 1]]))).toThrow(/await-roll/);
	});
});

describe("Earth grant (wrap-around)", () => {
	it("pays +200 when passing Earth from 26 to 2", () => {
		const state = roll(park(createGame(2), 0, 26), [[1, 3]]);
		expect(state.players[0]?.pos).toBe(2);
		expect(state.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
	});

	it("pays +200 when landing exactly on Earth", () => {
		const state = roll(park(createGame(2), 0, 26), [[1, 1]]);
		expect(state.players[0]?.pos).toBe(EARTH_INDEX);
		expect(state.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(state.events.some((event) => event.type === "earth-grant")).toBe(true);
	});

	it("pays +200 when passing Earth without landing on it", () => {
		const state = roll(park(createGame(2), 0, 25), [[2, 2]]);
		expect(state.players[0]?.pos).toBe(1);
		expect(state.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
	});
});

describe("wormholes", () => {
	it("Wormhole Alpha (7) warps forward 14 to 21 with no grant", () => {
		const state = roll(createGame(2), [[3, 4]]);
		expect(state.players[0]?.pos).toBe(WORMHOLE_BETA_INDEX);
		expect(state.players[0]?.credits).toBe(STARTING_CREDITS);
		expect(state.events).toContainEqual({
			type: "wormhole-warp",
			player: 0,
			from: WORMHOLE_ALPHA_INDEX,
			to: WORMHOLE_BETA_INDEX,
		});
	});

	it("Wormhole Beta (21) warps back to 7 and pays the Earth grant once", () => {
		const state = roll(park(createGame(2), 0, 10), [[5, 6]]);
		expect(state.players[0]?.pos).toBe(WORMHOLE_ALPHA_INDEX);
		expect(state.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		const grants = state.events.filter((event) => event.type === "earth-grant");
		expect(grants).toHaveLength(1);
	});

	it("does not re-trigger the warp chain when landing on the paired corner", () => {
		// 17 + 4 = 21 -> warp to 7; the ship must stay at 7 (no second warp).
		const state = roll(park(createGame(2), 0, WORMHOLE_BETA_INDEX - 4), [[1, 3]]);
		expect(state.players[0]?.pos).toBe(WORMHOLE_ALPHA_INDEX);
		const warps = state.events.filter((event) => event.type === "wormhole-warp");
		expect(warps).toHaveLength(1);
	});
});

describe("black hole", () => {
	function trapped(): GameState {
		// Capture on the landing roll, end the turn, then hand it back so the
		// next roll happens on a trapped player's turn (phase await-roll).
		const captured = roll(park(createGame(2), 0, 12), [[1, 1]]);
		return seat(endTurn(captured), 0);
	}

	it("captures a ship landing on 14", () => {
		const state = roll(park(createGame(2), 0, 12), [[1, 1]]);
		expect(state.players[0]?.inBlackHole).toBe(true);
		expect(state.players[0]?.blackHoleTurns).toBe(0);
		expect(state.phase).toBe("await-end");
		expect(state.events.some((event) => event.type === "blackhole-capture")).toBe(true);
	});

	it("opens the choice phase on a trapped non-doubles roll", () => {
		const state = roll(trapped(), [[1, 2]]);
		expect(state.phase).toBe("blackhole-choice");
		expect(state.players[0]?.inBlackHole).toBe(true);
		expect(state.players[0]?.blackHoleTurns).toBe(1);
		expect(state.players[0]?.pos).toBe(BLACKHOLE_INDEX);
	});

	it("frees the ship and moves it with the rolled dice when fuel is burned", () => {
		const chosen = roll(trapped(), [[1, 2]]);
		const state = escapeBlackHole(chosen);
		expect(state.players[0]?.inBlackHole).toBe(false);
		expect(state.players[0]?.credits).toBe(STARTING_CREDITS - 50);
		expect(state.players[0]?.pos).toBe(BLACKHOLE_INDEX + 3);
		expect(state.phase).toBe("await-end");
		expect(state.events).toContainEqual({ type: "fuel-paid", player: 0, amount: 50 });
		expect(state.events).toContainEqual({
			type: "blackhole-escape",
			player: 0,
			method: "fuel",
		});
	});

	it("ends the turn when the ship holds orbit inside the event horizon", () => {
		const chosen = roll(trapped(), [[1, 2]]);
		const state = endTurn(chosen);
		expect(state.currentPlayerIndex).toBe(1);
		expect(state.players[0]?.inBlackHole).toBe(true);
		expect(state.events.some((event) => event.type === "orbit-held")).toBe(true);
	});

	it("auto-pays fuel on the third trapped turn and moves", () => {
		// Turn 1: trapped, non-doubles -> choice -> hold orbit.
		let state = endTurn(roll(trapped(), [[1, 2]]));
		// Player 2 takes a plain turn.
		state = endTurn(roll(state, [[1, 1]]));
		// Turn 2: trapped again, non-doubles -> choice -> hold orbit.
		state = endTurn(roll(state, [[3, 4]]));
		state = endTurn(roll(state, [[2, 2]]));
		// Turn 3: trapped, non-doubles -> auto-pay fuel and move.
		state = roll(state, [[2, 3]]);
		expect(state.players[0]?.inBlackHole).toBe(false);
		expect(state.players[0]?.credits).toBe(STARTING_CREDITS - 50);
		expect(state.players[0]?.pos).toBe(BLACKHOLE_INDEX + 5);
		expect(state.phase).toBe("await-end");
	});

	it("frees the ship immediately on doubles and moves it", () => {
		const state = roll(trapped(), [[4, 4]]);
		expect(state.players[0]?.inBlackHole).toBe(false);
		expect(state.players[0]?.pos).toBe(BLACKHOLE_INDEX + 8);
		expect(state.phase).toBe("await-end");
		expect(state.events).toContainEqual({
			type: "blackhole-escape",
			player: 0,
			method: "doubles",
		});
	});

	it("refuses fuel escape outside the choice phase", () => {
		expect(() => escapeBlackHole(createGame(2))).toThrow(/blackhole-choice/);
	});
});

describe("turn rotation", () => {
	it.each([2, 3, 4])("cycles %i players back to the start", (count) => {
		let state = createGame(count);
		const order: number[] = [];
		for (let lap = 0; lap < count; lap += 1) {
			order.push(state.currentPlayerIndex);
			state = roll(state, [[1, 1]]);
			state = endTurn(state);
		}
		expect(order).toEqual(Array.from({ length: count }, (_, i) => i));
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.turn).toBe(count + 1);
		expect(state.dice).toBeNull();
		expect(state.phase).toBe("await-roll");
	});

	it("throws when ending a turn before rolling", () => {
		expect(() => endTurn(createGame(2))).toThrow(/await-end/);
	});
});

describe("determinism", () => {
	it("produces identical states from identical dice sequences", () => {
		const script: DiceScript = [
			[3, 4],
			[1, 2],
			[6, 6],
			[2, 2],
			[5, 1],
		];
		const a0 = createGame(3);
		const b0 = createGame(3);
		let a = a0;
		let b = b0;
		for (const [dieA, dieB] of script) {
			a = rollDiceAndMove(a, diceRng([[dieA, dieB]]));
			b = rollDiceAndMove(b, diceRng([[dieA, dieB]]));
			a = endTurn(a);
			b = endTurn(b);
		}
		expect(a).toEqual(b);
		expect(a0).not.toEqual(a);
	});
});
