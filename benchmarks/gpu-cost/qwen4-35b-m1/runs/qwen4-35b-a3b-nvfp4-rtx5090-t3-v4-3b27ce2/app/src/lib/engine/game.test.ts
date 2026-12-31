import { describe, expect, it } from "vitest";
import { BOARD, BOARD_SIZE, spaceAt } from "./board";
import type { DiceRoller } from "./game";
import {
	BLACK_HOLE_AUTO_PAY_TURNS,
	createGame,
	EARTH_GRANT,
	endTurn,
	FUEL_COST,
	payFuel,
	rollDiceAndMove,
	START_CREDITS,
} from "./game";
import type { GameState } from "./types";

/** Fixed dice roller for deterministic tests. */
function fixedDice(a: number, b: number): DiceRoller {
	return () => [a, b];
}

/** Build a state with the active player's position overridden (test setup only). */
function withPosition(state: GameState, pos: number, playerIndex = 0): GameState {
	return {
		...state,
		players: state.players.map((p, i) => (i === playerIndex ? { ...p, pos } : p)),
	};
}

function trapPlayer(state: GameState, playerIndex = 0): GameState {
	return {
		...state,
		players: state.players.map((p, i) =>
			i === playerIndex ? { ...p, pos: 14, inBlackHole: true, blackHoleTurns: 0 } : p,
		),
	};
}

describe("board data", () => {
	it("defines 28 spaces with corners at 0/7/14/21", () => {
		expect(BOARD).toHaveLength(BOARD_SIZE);
		expect(spaceAt(0).kind).toBe("earth");
		expect(spaceAt(7).kind).toBe("wormhole");
		expect(spaceAt(14).kind).toBe("blackhole");
		expect(spaceAt(21).kind).toBe("wormhole");
		expect(spaceAt(27).name).toBe("The Moon");
		expect(spaceAt(27).kind).toBe("property");
	});

	it("wraps indices modulo the ring", () => {
		expect(spaceAt(28)).toBe(spaceAt(0));
		expect(spaceAt(-1)).toBe(spaceAt(27));
	});

	it("follows the pair → galaxy → card → pair rhythm on each side", () => {
		const expectedDecks: Record<number, "anomaly" | "subspace"> = {
			0: "anomaly",
			7: "anomaly",
			14: "subspace",
			21: "subspace",
		};
		for (const base of [0, 7, 14, 21]) {
			const side = [1, 2, 3, 4, 5, 6].map((k) => spaceAt(base + k).kind);
			expect(side).toEqual([
				"property",
				"property",
				"galaxy",
				expectedDecks[base],
				"property",
				"property",
			]);
		}
	});
});

describe("createGame", () => {
	it.each([2, 3, 4] as const)("initializes %i players at Earth with %i CR", (count) => {
		const state = createGame(count);
		expect(state.players).toHaveLength(count);
		expect(state.phase).toBe("await-roll");
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.turn).toBe(1);
		expect(state.dice).toBeNull();
		for (const p of state.players) {
			expect(p.pos).toBe(0);
			expect(p.credits).toBe(START_CREDITS);
			expect(p.inBlackHole).toBe(false);
		}
		expect(state.players.map((p) => p.hull)).toEqual(
			["vanguard", "cassini", "helios", "aegis"].slice(0, count),
		);
	});
});

describe("turn rotation", () => {
	it.each([2, 3, 4] as const)("rotates %i players clockwise", (count) => {
		let state = createGame(count);
		const visited: number[] = [];
		for (let i = 0; i < count * 2; i += 1) {
			visited.push(state.currentPlayerIndex);
			state = endTurn(rollDiceAndMove(state, { rng: fixedDice(1, 2) }));
		}
		expect(visited).toEqual(Array.from({ length: count * 2 }, (_, i) => i % count));
		expect(state.turn).toBe(count * 2 + 1);
	});

	it("rejects rolling outside await-roll and ending outside await-end", () => {
		const state = createGame(2);
		const afterRoll = rollDiceAndMove(state, { rng: fixedDice(1, 2) });
		expect(() => rollDiceAndMove(afterRoll, { rng: fixedDice(1, 2) })).toThrowError(/await-end/);
		expect(() => endTurn(state)).toThrowError(/await-roll/);
	});
});

describe("movement & Earth payout", () => {
	it("advances clockwise by the dice total", () => {
		const state = rollDiceAndMove(createGame(2), { rng: fixedDice(1, 2) });
		expect(state.players[0]?.pos).toBe(3);
	});

	it("pays +200 exactly once when passing Earth (26 → 2)", () => {
		const state = withPosition(createGame(2), 26);
		const next = rollDiceAndMove(state, { rng: fixedDice(2, 1) });
		expect(next.players[0]?.pos).toBe(1);
		expect(next.players[0]?.credits).toBe(START_CREDITS + EARTH_GRANT);
		expect(next.events.filter((e) => e.type === "earthPayout")).toHaveLength(1);
	});

	it("pays +200 exactly once when landing exactly on Earth (26 → 0)", () => {
		const state = withPosition(createGame(2), 26);
		const next = rollDiceAndMove(state, { rng: fixedDice(1, 1) });
		expect(next.players[0]?.pos).toBe(0);
		expect(next.players[0]?.credits).toBe(START_CREDITS + EARTH_GRANT);
	});

	it("does not pay when Earth is not crossed", () => {
		const next = rollDiceAndMove(createGame(2), { rng: fixedDice(1, 2) });
		expect(next.players[0]?.pos).toBe(3);
		expect(next.players[0]?.credits).toBe(START_CREDITS);
	});

	it("records the full tile path for choreography", () => {
		const state = withPosition(createGame(2), 26);
		const next = rollDiceAndMove(state, { rng: fixedDice(2, 1) });
		const moved = next.events.find((e) => e.type === "moved");
		expect(moved?.type === "moved" && moved.path).toEqual([27, 0, 1]);
	});
});

describe("wormholes", () => {
	it("Alpha (7) warps forward 14 spaces to 21 without payout", () => {
		const state = withPosition(createGame(2), 0);
		const next = rollDiceAndMove(state, { rng: fixedDice(4, 3) });
		expect(next.players[0]?.pos).toBe(21);
		expect(next.players[0]?.credits).toBe(START_CREDITS);
		const warp = next.events.find((e) => e.type === "warp");
		expect(warp?.type === "warp" && [warp.from, warp.to, warp.passesEarth]).toEqual([7, 21, false]);
	});

	it("Beta (21) warps to 7, passing Earth and collecting +200", () => {
		const state = withPosition(createGame(2), 15);
		const next = rollDiceAndMove(state, { rng: fixedDice(2, 4) }); // 15 + 6 = 21
		expect(next.players[0]?.pos).toBe(7);
		expect(next.players[0]?.credits).toBe(START_CREDITS + EARTH_GRANT);
		const warp = next.events.find((e) => e.type === "warp");
		expect(warp?.type === "warp" && [warp.from, warp.to, warp.passesEarth]).toEqual([21, 7, true]);
	});

	it("never re-warps the warp destination", () => {
		// Landing on 7 warps to 21; the ship must stay at 21 (not warp again to 7).
		const state = withPosition(createGame(2), 0);
		const next = rollDiceAndMove(state, { rng: fixedDice(4, 3) });
		expect(next.players[0]?.pos).toBe(21);
		expect(next.events.filter((e) => e.type === "warp")).toHaveLength(1);
	});
});

describe("black hole", () => {
	it("captures a ship landing on 14", () => {
		const state = withPosition(createGame(2), 0);
		const next = rollDiceAndMove(state, { rng: fixedDice(7, 7) });
		expect(next.players[0]?.pos).toBe(14);
		expect(next.players[0]?.inBlackHole).toBe(true);
		expect(next.players[0]?.blackHoleTurns).toBe(0);
		expect(next.events.some((e) => e.type === "trapped")).toBe(true);
	});

	it("frees a trapped ship on doubles and moves it", () => {
		const state = trapPlayer(createGame(2));
		const next = rollDiceAndMove(state, { rng: fixedDice(3, 3) });
		const p = next.players[0];
		expect(p?.inBlackHole).toBe(false);
		expect(p?.blackHoleTurns).toBe(0);
		expect(p?.pos).toBe(20); // 14 + 6
		expect(next.events.some((e) => e.type === "freed" && e.by === "doubles")).toBe(true);
	});

	it("burns fuel and stays trapped on non-doubles", () => {
		const state = trapPlayer(createGame(2));
		const next = rollDiceAndMove(state, { rng: fixedDice(2, 3) });
		expect(next.players[0]?.credits).toBe(START_CREDITS - FUEL_COST);
		expect(next.players[0]?.inBlackHole).toBe(true);
		expect(next.players[0]?.blackHoleTurns).toBe(1);
		expect(next.players[0]?.pos).toBe(14);
	});

	it(`auto-pays and frees on the ${BLACK_HOLE_AUTO_PAY_TURNS}rd trapped turn`, () => {
		// Each trapped roll ends the turn; reset the phase to simulate the next
		// trapped turn of the same player (hotseat interleaving is orthogonal).
		let state = trapPlayer(createGame(2));
		for (let i = 1; i < BLACK_HOLE_AUTO_PAY_TURNS; i += 1) {
			state = rollDiceAndMove(state, { rng: fixedDice(2, 3) });
			expect(state.players[0]?.inBlackHole).toBe(true);
			expect(state.players[0]?.blackHoleTurns).toBe(i);
			state = { ...state, phase: "await-roll" };
		}
		const freed = rollDiceAndMove(state, { rng: fixedDice(4, 1) });
		expect(freed.players[0]?.inBlackHole).toBe(false);
		expect(freed.players[0]?.blackHoleTurns).toBe(0);
		expect(freed.players[0]?.pos).toBe(14); // released without moving
		expect(freed.players[0]?.credits).toBe(START_CREDITS - FUEL_COST * BLACK_HOLE_AUTO_PAY_TURNS);
		expect(freed.events.some((e) => e.type === "freed" && e.by === "forced")).toBe(true);
	});

	it("releases voluntarily via payFuel without moving", () => {
		const state = trapPlayer(createGame(2));
		const next = payFuel(state);
		expect(next.players[0]?.credits).toBe(START_CREDITS - FUEL_COST);
		expect(next.players[0]?.inBlackHole).toBe(false);
		expect(next.players[0]?.pos).toBe(14);
		expect(next.phase).toBe("await-end");
		expect(next.events.some((e) => e.type === "freed" && e.by === "fuel")).toBe(true);
	});

	it("rejects payFuel when not trapped or wrong phase", () => {
		const state = createGame(2);
		expect(() => payFuel(state)).toThrowError(/not trapped/);
		const afterRoll = rollDiceAndMove(state, { rng: fixedDice(1, 2) });
		expect(() => payFuel(afterRoll)).toThrowError(/not trapped/);
	});
});

describe("event hygiene", () => {
	it("resets events on endTurn and clears dice", () => {
		const rolled = rollDiceAndMove(createGame(2), { rng: fixedDice(1, 2) });
		expect(rolled.events.length).toBeGreaterThan(0);
		const next = endTurn(rolled);
		expect(next.events).toEqual([]);
		expect(next.dice).toBeNull();
		expect(next.phase).toBe("await-roll");
	});

	it("does not mutate the previous state (immutability)", () => {
		const state = createGame(2);
		const before = state.players[0];
		if (!before) throw new Error("test setup: missing player");
		const snapshot = structuredClone(before);
		rollDiceAndMove(state, { rng: fixedDice(1, 2) });
		expect(state.players[0]).toEqual(snapshot);
		expect(state.phase).toBe("await-roll");
	});
});
