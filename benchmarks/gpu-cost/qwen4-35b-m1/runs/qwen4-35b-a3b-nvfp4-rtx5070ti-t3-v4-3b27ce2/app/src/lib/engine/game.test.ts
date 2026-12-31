/**
 * Deterministic unit tests for the Milestone 1 movement engine.
 *
 * Dice are injected through a queued RNG helper (never Math.random), so every
 * assertion below is reproducible. Test-only state surgery (`placePlayer`)
 * builds fresh states — the engine functions themselves stay pure.
 */
import { describe, expect, it } from "vitest";
import { BOARD, getSpace } from "./board";
import {
	AUTO_PAY_TURN,
	createGame,
	DEFAULT_FLEET,
	EARTH_GRANT,
	endTurn,
	FUEL_COST,
	mulberry32,
	payFuel,
	rollDiceAndMove,
	STARTING_CREDITS,
} from "./game";
import type { GameState, Player, Rng } from "./types";

/** RNG that yields the exact die faces requested, in order. */
function diceRng(faces: number[]): Rng {
	let cursor = 0;
	return () => {
		const face = faces[cursor];
		cursor += 1;
		if (face === undefined) {
			throw new Error("diceRng exhausted — engine consumed more rng calls than expected");
		}
		// rollDie = 1 + floor(rng() * 6); mid-face offset avoids float edge cases.
		return (face - 0.5) / 6;
	};
}

/** Test-only setup: reposition a commander without triggering landing rules. */
function placePlayer(state: GameState, id: number, pos: number): GameState {
	return {
		...state,
		players: state.players.map((player) =>
			player.id === id ? { ...player, pos, inBlackHole: false, blackHoleTurns: 0 } : player,
		),
	};
}

/** Test-only setup: trap a commander at the Black Hole (as if just landed). */
function trapPlayer(state: GameState, id: number): GameState {
	return {
		...state,
		players: state.players.map((player) =>
			player.id === id ? { ...player, pos: 14, inBlackHole: true, blackHoleTurns: 0 } : player,
		),
	};
}

function playerOf(state: GameState, id: number): Player {
	const player = state.players.find((candidate) => candidate.id === id);
	if (!player) throw new Error(`no player ${id}`);
	return player;
}

function activePlayer(state: GameState): Player {
	return playerOf(state, state.currentPlayerIndex);
}

describe("board data", () => {
	it("has exactly 28 spaces with corners at 0/7/14/21 and Moon at 27", () => {
		expect(BOARD).toHaveLength(28);
		expect(getSpace(0).name).toBe("Earth");
		expect(getSpace(7).name).toBe("Wormhole Alpha");
		expect(getSpace(14).name).toBe("Black Hole");
		expect(getSpace(21).name).toBe("Wormhole Beta");
		expect(getSpace(27).name).toBe("The Moon");
		expect(getSpace(0).kind).toBe("corner");
		expect(getSpace(7).kind).toBe("corner");
		expect(getSpace(14).kind).toBe("corner");
		expect(getSpace(21).kind).toBe("corner");
	});

	it("follows the per-side rhythm: pair → Galaxy → Card → pair", () => {
		for (const sideStart of [1, 8, 15, 22]) {
			expect(getSpace(sideStart).kind).toBe("property");
			expect(getSpace(sideStart + 1).kind).toBe("property");
			expect(getSpace(sideStart + 2).kind).toBe("galaxy");
			expect(getSpace(sideStart + 3).kind).toBe("card");
			expect(getSpace(sideStart + 4).kind).toBe("property");
			expect(getSpace(sideStart + 5).kind).toBe("property");
		}
		expect(getSpace(3).name).toBe("Andromeda");
		expect(getSpace(10).name).toBe("Whirlpool");
		expect(getSpace(17).name).toBe("Sombrero");
		expect(getSpace(24).name).toBe("Triangulum");
		const anomaly = getSpace(4);
		const subspace = getSpace(11);
		expect(anomaly.kind === "card" && anomaly.deck).toBe("anomaly");
		expect(subspace.kind === "card" && subspace.deck).toBe("subspace");
	});

	it("prices every property and wraps negative indices", () => {
		for (const space of BOARD) {
			if (space.kind === "property") {
				expect(space.price).toBeGreaterThan(0);
				expect(space.rent.base).toBeGreaterThan(0);
				expect(space.rent.systemBonus).toBe(space.rent.base * 2);
			}
		}
		expect(getSpace(-1).index).toBe(27);
		expect(getSpace(28).index).toBe(0);
	});
});

describe("createGame", () => {
	it.each([2, 3, 4] as const)("initializes %i players docked at Earth", (count) => {
		const state = createGame(count);
		expect(state.players).toHaveLength(count);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.phase).toBe("await-roll");
		expect(state.round).toBe(1);
		expect(state.dice).toBeNull();
		for (const player of state.players) {
			expect(player.pos).toBe(0);
			expect(player.credits).toBe(STARTING_CREDITS);
			expect(player.inBlackHole).toBe(false);
			expect(player.blackHoleTurns).toBe(0);
		}
		expect(state.players.map((player) => player.hull)).toEqual(
			DEFAULT_FLEET.slice(0, count).map((seat) => seat.hull),
		);
		expect(state.log).toHaveLength(1);
	});

	it("rejects out-of-range player counts", () => {
		expect(() => createGame(1 as 2)).toThrowError();
		expect(() => createGame(5 as 4)).toThrowError();
	});
});

describe("turn rotation", () => {
	it.each([2, 3, 4] as const)(
		"rotates %i players clockwise and increments the round on wrap",
		(count) => {
			let state = createGame(count);
			for (let lap = 0; lap < 2; lap += 1) {
				for (let turn = 0; turn < count; turn += 1) {
					expect(activePlayer(state).id).toBe((lap * count + turn) % count);
					state = rollDiceAndMove(state, diceRng([2, 3]));
					expect(state.phase).toBe("await-end");
					state = endTurn(state);
				}
			}
			expect(state.round).toBe(3);
			expect(state.currentPlayerIndex).toBe(0);
			expect(state.phase).toBe("await-roll");
		},
	);

	it("endTurn always advances even when the active commander is trapped", () => {
		let state = trapPlayer(createGame(2), 0);
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(1);
		expect(playerOf(state, 0).inBlackHole).toBe(true);
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.round).toBe(2);
	});
});

describe("movement & wrap-around", () => {
	it("advances the active player by the dice total", () => {
		const state = rollDiceAndMove(placePlayer(createGame(2), 0, 3), diceRng([2, 3]));
		expect(playerOf(state, 0).pos).toBe(8);
		expect(state.dice).toEqual([2, 3]);
		expect(playerOf(state, 0).credits).toBe(STARTING_CREDITS);
	});

	it("pays the Earth grant exactly once when wrapping 26 → 2", () => {
		const state = rollDiceAndMove(placePlayer(createGame(2), 0, 26), diceRng([1, 3]));
		expect(playerOf(state, 0).pos).toBe(2);
		expect(playerOf(state, 0).credits).toBe(STARTING_CREDITS + EARTH_GRANT);
	});

	it("pays the Earth grant when landing directly on Earth (26 + 2 → 0)", () => {
		const state = rollDiceAndMove(placePlayer(createGame(2), 0, 26), diceRng([1, 2]));
		expect(playerOf(state, 0).pos).toBe(1);
		expect(playerOf(state, 0).credits).toBe(STARTING_CREDITS + EARTH_GRANT);
	});

	it("passes Earth on a mid-ring wrap (20 + 12 → 4)", () => {
		const state = rollDiceAndMove(placePlayer(createGame(2), 0, 20), diceRng([6, 6]));
		expect(playerOf(state, 0).pos).toBe(4);
		expect(playerOf(state, 0).credits).toBe(STARTING_CREDITS + EARTH_GRANT);
	});

	it("never double-counts the Earth grant across a wrap + wormhole warp", () => {
		const state = rollDiceAndMove(placePlayer(createGame(2), 0, 25), diceRng([5, 5]));
		// 25 + 10 = 35 → passes Earth (+200), lands on Wormhole Alpha, warps to 21.
		// The 7→21 warp must NOT pay a second grant (that would make 1900).
		expect(playerOf(state, 0).pos).toBe(21);
		expect(playerOf(state, 0).credits).toBe(STARTING_CREDITS + EARTH_GRANT);
	});
});

describe("wormholes", () => {
	it("warps landing on Wormhole Alpha (7) forward to Beta (21) without a grant", () => {
		const state = rollDiceAndMove(placePlayer(createGame(2), 0, 5), diceRng([1, 1]));
		expect(playerOf(state, 0).pos).toBe(21);
		expect(playerOf(state, 0).credits).toBe(STARTING_CREDITS);
	});

	it("warps landing on Wormhole Beta (21) back to Alpha (7) with the Earth grant", () => {
		const state = rollDiceAndMove(placePlayer(createGame(2), 0, 19), diceRng([1, 1]));
		expect(playerOf(state, 0).pos).toBe(7);
		expect(playerOf(state, 0).credits).toBe(STARTING_CREDITS + EARTH_GRANT);
	});

	it("does not re-warp a commander warped onto the opposite wormhole", () => {
		// 15 + 6 = 21 → warp to 7; the arrival at 7 must not chain back to 21.
		const state = rollDiceAndMove(placePlayer(createGame(2), 0, 15), diceRng([5, 1]));
		expect(playerOf(state, 0).pos).toBe(7);
		expect(playerOf(state, 0).credits).toBe(STARTING_CREDITS + EARTH_GRANT);
	});
});

describe("black hole", () => {
	it("traps a commander landing on 14", () => {
		const state = rollDiceAndMove(placePlayer(createGame(2), 0, 12), diceRng([1, 1]));
		const trapped = playerOf(state, 0);
		expect(trapped.pos).toBe(14);
		expect(trapped.inBlackHole).toBe(true);
		expect(trapped.blackHoleTurns).toBe(0);
	});

	it("frees and moves a trapped commander who rolls doubles", () => {
		let state = trapPlayer(createGame(2), 0);
		state = rollDiceAndMove(state, diceRng([3, 3]));
		const freed = playerOf(state, 0);
		expect(freed.inBlackHole).toBe(false);
		expect(freed.blackHoleTurns).toBe(0);
		expect(freed.pos).toBe(20);
		expect(state.phase).toBe("await-end");
	});

	it("counts non-doubles trapped turns without moving", () => {
		let state = trapPlayer(createGame(2), 0);
		state = rollDiceAndMove(state, diceRng([1, 2]));
		expect(playerOf(state, 0).inBlackHole).toBe(true);
		expect(playerOf(state, 0).blackHoleTurns).toBe(1);
		expect(playerOf(state, 0).pos).toBe(14);
		state = endTurn(endTurn(state));
		state = rollDiceAndMove(state, diceRng([4, 5]));
		expect(playerOf(state, 0).blackHoleTurns).toBe(2);
	});

	it(`auto-pays fuel on trapped turn ${AUTO_PAY_TURN}`, () => {
		let state = trapPlayer(createGame(2), 0);
		for (let turn = 1; turn < AUTO_PAY_TURN; turn += 1) {
			state = rollDiceAndMove(state, diceRng([1, 2]));
			expect(playerOf(state, 0).inBlackHole).toBe(true);
			state = endTurn(endTurn(state));
		}
		state = rollDiceAndMove(state, diceRng([2, 5]));
		const freed = playerOf(state, 0);
		expect(freed.inBlackHole).toBe(false);
		expect(freed.credits).toBe(STARTING_CREDITS - FUEL_COST);
		expect(freed.pos).toBe(14);
	});

	it("waives the auto-pay deficit when reserves fall short (no deadlock)", () => {
		let state = trapPlayer(createGame(2), 0);
		state = {
			...state,
			players: state.players.map((player) =>
				player.id === 0 ? { ...player, credits: 30 } : player,
			),
		};
		for (let turn = 0; turn < AUTO_PAY_TURN; turn += 1) {
			state = rollDiceAndMove(state, diceRng([1, 2]));
			state = endTurn(endTurn(state));
		}
		const freed = playerOf(state, 0);
		expect(freed.inBlackHole).toBe(false);
		expect(freed.credits).toBe(0);
		expect(state.log.some((entry) => entry.text.includes("waived"))).toBe(true);
	});

	it("payFuel frees the commander and keeps the turn rollable", () => {
		let state = trapPlayer(createGame(2), 0);
		state = payFuel(state);
		const paid = playerOf(state, 0);
		expect(paid.inBlackHole).toBe(false);
		expect(paid.credits).toBe(STARTING_CREDITS - FUEL_COST);
		expect(state.phase).toBe("await-roll");
		state = rollDiceAndMove(state, diceRng([1, 2]));
		expect(playerOf(state, 0).pos).toBe(17);
	});

	it("payFuel is rejected (state preserved) when credits fall short", () => {
		let state = trapPlayer(createGame(2), 0);
		state = {
			...state,
			players: state.players.map((player) =>
				player.id === 0 ? { ...player, credits: 40 } : player,
			),
		};
		const after = payFuel(state);
		expect(playerOf(after, 0).inBlackHole).toBe(true);
		expect(playerOf(after, 0).credits).toBe(40);
		expect(after.log.length).toBeGreaterThan(state.log.length);
	});

	it("payFuel throws for a free commander", () => {
		expect(() => payFuel(createGame(2))).toThrowError();
	});
});

describe("engine contracts", () => {
	it("returns frozen states and never mutates the input", () => {
		const state = placePlayer(createGame(3), 0, 26);
		const snapshot = JSON.stringify(state);
		const next = rollDiceAndMove(state, diceRng([1, 1]));
		expect(JSON.stringify(state)).toBe(snapshot);
		expect(Object.isFrozen(next)).toBe(true);
		expect(next).not.toBe(state);
		expect(Object.isFrozen(next.players)).toBe(true);
	});

	it("rejects rolls outside the await-roll phase", () => {
		const state = rollDiceAndMove(createGame(2), diceRng([1, 1]));
		expect(() => rollDiceAndMove(state, diceRng([1, 1]))).toThrowError();
	});

	it("mulberry32 is deterministic per seed and varied across seeds", () => {
		const a = mulberry32(1234);
		const b = mulberry32(1234);
		const c = mulberry32(9876);
		const seqA = [a(), a(), a()];
		const seqB = [b(), b(), b()];
		expect(seqA).toEqual(seqB);
		expect(seqA).not.toEqual([c(), c(), c()]);
		for (const value of seqA) {
			expect(value).toBeGreaterThanOrEqual(0);
			expect(value).toBeLessThan(1);
		}
	});

	it("default rng produces legal dice faces over many rolls", () => {
		let state = createGame(2);
		for (let i = 0; i < 60; i += 1) {
			state = rollDiceAndMove(state);
			const dice = state.dice;
			expect(dice).not.toBeNull();
			if (dice) {
				expect(dice[0]).toBeGreaterThanOrEqual(1);
				expect(dice[0]).toBeLessThanOrEqual(6);
				expect(dice[1]).toBeGreaterThanOrEqual(1);
				expect(dice[1]).toBeLessThanOrEqual(6);
			}
			state = endTurn(state);
		}
	});
});
