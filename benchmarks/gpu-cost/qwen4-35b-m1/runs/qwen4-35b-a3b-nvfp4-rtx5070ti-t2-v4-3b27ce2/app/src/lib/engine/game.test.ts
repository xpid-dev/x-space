/**
 * Deterministic unit tests for the headless movement engine.
 * Dice are injected via scripted RNGs — no Math.random, no sleeps.
 */
import { describe, expect, it } from "vitest";
import { SPACES } from "./board";
import {
	BLACK_HOLE_AUTO_ESCAPE_TURNS,
	createGame,
	createSeededRng,
	DEFAULT_STARTING_CREDITS,
	EARTH_GRANT,
	endTurn,
	escapeBlackHole,
	FUEL_COST,
	rollDiceAndMove,
} from "./game";
import { BOARD_SIZE, type DiceRng, type GameState, type Player } from "./types";

/** RNG that yields exact scripted die faces (each call consumes one die). */
function scriptedRng(dice: readonly number[]): DiceRng {
	const values = dice.map((d) => (d - 1 + 0.5) / 6);
	let cursor = 0;
	return () => {
		if (cursor >= values.length) {
			throw new Error("scripted rng exhausted");
		}
		const value = values[cursor];
		cursor += 1;
		if (value === undefined) {
			throw new Error("scripted rng encountered a hole");
		}
		return value;
	};
}

function place(state: GameState, id: number, patch: Partial<Player>): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === id ? { ...p, ...patch } : p)),
	};
}

function active(state: GameState): Player {
	const player = state.players[state.currentPlayerIndex];
	if (!player) {
		throw new Error("no active player");
	}
	return player;
}

describe("createGame", () => {
	it.each([2, 3, 4] as const)("initializes a %i-player match at Earth", (count) => {
		const state = createGame(count);
		expect(state.players).toHaveLength(count);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.round).toBe(1);
		expect(state.lastRoll).toBeNull();
		expect(state.rolledThisTurn).toBe(false);
		for (const player of state.players) {
			expect(player.position).toBe(0);
			expect(player.credits).toBe(DEFAULT_STARTING_CREDITS);
			expect(player.inBlackHole).toBe(false);
			expect(player.blackHoleTurns).toBe(0);
		}
	});

	it("assigns the four bespoke hull classes in order", () => {
		const state = createGame(4);
		expect(state.players.map((p) => p.shipId)).toEqual(["vanguard", "cassini", "helios", "aegis"]);
		expect(state.players.map((p) => p.name)).toEqual([
			"VANGUARD-1",
			"CASSINI-2",
			"HELIOS-3",
			"AEGIS-4",
		]);
	});

	it("accepts a custom starting credit reserve", () => {
		expect(createGame(2, { startingCredits: 900 }).players[0]?.credits).toBe(900);
	});

	it("rejects player counts outside 2–4", () => {
		expect(() => createGame(1 as 2)).toThrow(RangeError);
		expect(() => createGame(5 as 2)).toThrow(RangeError);
	});
});

describe("board data", () => {
	it("has exactly 28 spaces with corners at 0/7/14/21", () => {
		expect(SPACES).toHaveLength(BOARD_SIZE);
		expect(SPACES[0]?.kind).toBe("corner");
		expect(SPACES[7]?.kind).toBe("corner");
		expect(SPACES[14]?.kind).toBe("corner");
		expect(SPACES[21]?.kind).toBe("corner");
	});

	it("names the canonical corner and prime spaces", () => {
		expect(SPACES[0]?.name).toBe("Earth");
		expect(SPACES[7]?.name).toBe("Wormhole Alpha");
		expect(SPACES[14]?.name).toBe("Black Hole");
		expect(SPACES[21]?.name).toBe("Wormhole Beta");
		expect(SPACES[27]?.name).toBe("The Moon");
	});
});

describe("turn rotation", () => {
	it("rotates 2 players and wraps the round counter", () => {
		let state = createGame(2);
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(1);
		expect(state.round).toBe(1);
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.round).toBe(2);
	});

	it("rotates 3 players through a full cycle", () => {
		let state = createGame(3);
		const seen: number[] = [];
		for (let i = 0; i < 6; i += 1) {
			seen.push(state.currentPlayerIndex);
			state = endTurn(state);
		}
		expect(seen).toEqual([0, 1, 2, 0, 1, 2]);
		expect(state.round).toBe(3);
	});

	it("rotates 4 players through a full cycle", () => {
		let state = createGame(4);
		const seen: number[] = [];
		for (let i = 0; i < 8; i += 1) {
			seen.push(state.currentPlayerIndex);
			state = endTurn(state);
		}
		expect(seen).toEqual([0, 1, 2, 3, 0, 1, 2, 3]);
		expect(state.round).toBe(3);
	});

	it("endTurn clears the dice readout and the resolved flag", () => {
		let state = createGame(2);
		state = rollDiceAndMove(state, scriptedRng([2, 3]));
		expect(state.rolledThisTurn).toBe(true);
		expect(state.lastRoll?.total).toBe(5);
		state = endTurn(state);
		expect(state.lastRoll).toBeNull();
		expect(state.rolledThisTurn).toBe(false);
	});
});

describe("movement & Earth payout", () => {
	it("advances the active player clockwise", () => {
		const state = rollDiceAndMove(createGame(2), scriptedRng([2, 3]));
		expect(active(state).position).toBe(5);
		expect(state.lastRoll).toEqual({ dice: [2, 3], total: 5, doubles: false });
	});

	it("passes Earth from 26 → 2 and credits +200", () => {
		const base = place(createGame(2), 0, { position: 26 });
		const state = rollDiceAndMove(base, scriptedRng([2, 2]));
		expect(active(state).position).toBe(2);
		expect(active(state).credits).toBe(DEFAULT_STARTING_CREDITS + EARTH_GRANT);
	});

	it("lands on Earth and credits +200", () => {
		const base = place(createGame(2), 0, { position: 26 });
		const state = rollDiceAndMove(base, scriptedRng([1, 1]));
		expect(active(state).position).toBe(0);
		expect(active(state).credits).toBe(DEFAULT_STARTING_CREDITS + EARTH_GRANT);
	});

	it("does not pay the grant when Earth is not passed", () => {
		const state = rollDiceAndMove(createGame(2), scriptedRng([1, 2]));
		expect(active(state).position).toBe(3);
		expect(active(state).credits).toBe(DEFAULT_STARTING_CREDITS);
	});
});

describe("wormholes", () => {
	it("Wormhole Alpha (7) warps forward 14 to 21 without a grant", () => {
		const base = place(createGame(2), 0, { position: 1 });
		const state = rollDiceAndMove(base, scriptedRng([2, 4]));
		expect(active(state).position).toBe(21);
		expect(active(state).credits).toBe(DEFAULT_STARTING_CREDITS);
	});

	it("Wormhole Beta (21) warps to 7, passes Earth, and credits +200", () => {
		const base = place(createGame(2), 0, { position: 15 });
		const state = rollDiceAndMove(base, scriptedRng([3, 3]));
		expect(active(state).position).toBe(7);
		expect(active(state).credits).toBe(DEFAULT_STARTING_CREDITS + EARTH_GRANT);
	});

	it("never chains a re-warp on the warp landing", () => {
		// Landing on 7 warps to 21; 21 is a wormhole too, but no second warp or grant.
		const base = place(createGame(2), 0, { position: 1 });
		const state = rollDiceAndMove(base, scriptedRng([2, 4]));
		expect(active(state).position).toBe(21);
		expect(active(state).inBlackHole).toBe(false);
	});
});

describe("black hole", () => {
	it("traps a ship landing on 14", () => {
		const base = place(createGame(2), 0, { position: 8 });
		const state = rollDiceAndMove(base, scriptedRng([3, 3]));
		expect(active(state).position).toBe(14);
		expect(active(state).inBlackHole).toBe(true);
		expect(active(state).blackHoleTurns).toBe(0);
	});

	it("frees and moves the ship when doubles are rolled while trapped", () => {
		const base = place(createGame(2), 0, { position: 14, inBlackHole: true });
		const state = rollDiceAndMove(base, scriptedRng([2, 2]));
		expect(active(state).inBlackHole).toBe(false);
		expect(active(state).blackHoleTurns).toBe(0);
		expect(active(state).position).toBe(18);
	});

	it("counts non-doubles trapped turns without moving", () => {
		let state = place(createGame(2), 0, { position: 14, inBlackHole: true });
		state = rollDiceAndMove(state, scriptedRng([1, 2]));
		expect(active(state).blackHoleTurns).toBe(1);
		expect(active(state).inBlackHole).toBe(true);
		expect(active(state).position).toBe(14);
		state = rollDiceAndMove(endTurn(state), scriptedRng([2, 1]));
		// Second commander rolls; trap state belongs to player 0 only.
		expect(active(state).position).toBe(3);
	});

	it("auto-burns fuel on the third trapped turn and frees the ship in place", () => {
		let state = place(createGame(2), 0, { position: 14, inBlackHole: true });
		for (let turn = 0; turn < BLACK_HOLE_AUTO_ESCAPE_TURNS; turn += 1) {
			state = rollDiceAndMove(state, scriptedRng([1, 2]));
			expect(active(state).position).toBe(14);
			// Pass play around so player 0 faces the Event Horizon again.
			state = endTurn(endTurn(state));
		}
		expect(active(state).inBlackHole).toBe(false);
		expect(active(state).blackHoleTurns).toBe(0);
		expect(active(state).credits).toBe(DEFAULT_STARTING_CREDITS - FUEL_COST);
	});

	it("floors the fuel payment at zero credits", () => {
		const base = place(createGame(2), 0, {
			position: 14,
			inBlackHole: true,
			credits: 30,
			blackHoleTurns: BLACK_HOLE_AUTO_ESCAPE_TURNS - 1,
		});
		const state = rollDiceAndMove(base, scriptedRng([1, 2]));
		expect(active(state).credits).toBe(0);
		expect(active(state).inBlackHole).toBe(false);
	});

	it("escapeBlackHole burns fuel, frees in place, and consumes the turn", () => {
		const base = place(createGame(2), 0, { position: 14, inBlackHole: true });
		const state = escapeBlackHole(base);
		expect(active(state).inBlackHole).toBe(false);
		expect(active(state).position).toBe(14);
		expect(active(state).credits).toBe(DEFAULT_STARTING_CREDITS - FUEL_COST);
		expect(state.rolledThisTurn).toBe(true);
	});

	it("escapeBlackHole rejects free ships and already-resolved turns", () => {
		expect(() => escapeBlackHole(createGame(2))).toThrow(/not trapped/);
		const rolled = rollDiceAndMove(createGame(2), scriptedRng([1, 1]));
		const trapped = place(rolled, 0, { position: 14, inBlackHole: true });
		expect(() => escapeBlackHole(trapped)).toThrow(/already resolved/);
	});
});

describe("engine discipline", () => {
	it("refuses a second roll in the same turn", () => {
		const state = rollDiceAndMove(createGame(2), scriptedRng([1, 2]));
		expect(() => rollDiceAndMove(state, scriptedRng([2, 2]))).toThrow(/already resolved/);
	});

	it("never mutates the input state", () => {
		const base = place(createGame(3), 0, { position: 26 });
		const snapshot = structuredClone(base);
		rollDiceAndMove(base, scriptedRng([2, 2]));
		expect(base).toEqual(snapshot);
	});

	it("produces identical outcomes for identical seeds", () => {
		const run = (seed: number) => {
			let state = createGame(2);
			const rng = createSeededRng(seed);
			const trail: number[] = [];
			for (let i = 0; i < 12; i += 1) {
				state = rollDiceAndMove(state, rng);
				trail.push(active(state).position);
				state = endTurn(state);
			}
			return trail;
		};
		expect(run(42)).toEqual(run(42));
		expect(run(42)).not.toEqual(run(43));
	});

	it("createSeededRng stays inside [0, 1)", () => {
		const rng = createSeededRng(7);
		for (let i = 0; i < 500; i += 1) {
			const value = rng();
			expect(value).toBeGreaterThanOrEqual(0);
			expect(value).toBeLessThan(1);
		}
	});
});
