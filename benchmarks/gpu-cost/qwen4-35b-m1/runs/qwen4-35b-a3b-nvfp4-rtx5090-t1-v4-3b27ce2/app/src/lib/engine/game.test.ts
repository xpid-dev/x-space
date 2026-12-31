/**
 * Milestone 1 engine tests — deterministic, RNG-injected, no wall-clock timers.
 * Covers: player setup/rotation, wrap-around + Earth payout, both wormholes
 * (including the no-ping-pong invariant), and full Black Hole semantics.
 */
import { describe, expect, it } from "vitest";
import {
	BLACKHOLE_INDEX,
	BOARD,
	BOARD_SIZE,
	EARTH_INDEX,
	FUEL_COST,
	GO_CREDITS,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
} from "./board";
import {
	CALLSIGNS,
	createGame,
	DEFAULT_STARTING_CREDITS,
	endTurn,
	payBlackHoleFuel,
	rollDiceAndMove,
} from "./game";
import type { DieValue, GameState, Player, Rng } from "./types";

type DicePair = readonly [DieValue, DieValue];

/** RNG that scripts exact die values in order; throws if over-consumed. */
function scriptedRng(dice: readonly DicePair[]): Rng {
	const queue = dice.flatMap(([a, b]) => [a, b] as const);
	let cursor = 0;
	return () => {
		const value = queue[cursor];
		if (value === undefined) throw new Error("scriptedRng exhausted");
		cursor += 1;
		// Map die face v into rng() bucket [(v-1)/6, v/6).
		return (value - 0.5) / 6;
	};
}

function gameWith(dice: readonly DicePair[], playerCount = 2): GameState {
	return createGame(playerCount, { rng: scriptedRng(dice) });
}

function place(state: GameState, index: number, pos: number): GameState {
	return {
		...state,
		players: state.players.map((player, i) =>
			i === index ? { ...player, pos, inBlackHole: false, blackHoleTurns: 0 } : player,
		),
	};
}

function trap(state: GameState, index: number): GameState {
	return {
		...state,
		players: state.players.map((player, i) =>
			i === index ? { ...player, inBlackHole: true, blackHoleTurns: 0 } : player,
		),
	};
}

function activePlayer(state: GameState): Player {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new Error("no active player");
	return player;
}

describe("createGame", () => {
	it("rejects player counts outside 2–4", () => {
		expect(() => createGame(1, { rng: Math.random })).toThrow();
		expect(() => createGame(5, { rng: Math.random })).toThrow();
	});

	it("seats 2, 3, and 4 players at Earth with starting credits", () => {
		for (const count of [2, 3, 4] as const) {
			const state = createGame(count, { rng: Math.random });
			expect(state.players).toHaveLength(count);
			expect(state.currentPlayerIndex).toBe(0);
			expect(state.turnCount).toBe(0);
			expect(state.phase).toBe("roll");
			expect(state.dice).toBeNull();
			for (const [id, player] of state.players.entries()) {
				expect(player.id).toBe(id);
				expect(player.pos).toBe(EARTH_INDEX);
				expect(player.credits).toBe(DEFAULT_STARTING_CREDITS);
				expect(player.inBlackHole).toBe(false);
				expect(player.blackHoleTurns).toBe(0);
				expect(player.name).toBe(CALLSIGNS[player.hullClass]);
			}
		}
	});

	it("accepts a custom starting credit reserve", () => {
		const state = createGame(2, { rng: Math.random, startingCredits: 0 });
		expect(activePlayer(state).credits).toBe(0);
		expect(() => createGame(2, { rng: Math.random, startingCredits: -1 })).toThrow();
	});
});

describe("turn rotation", () => {
	const calm: DicePair[] = [
		[1, 1],
		[1, 2],
		[2, 2],
		[1, 3],
	];

	it("rotates 2 players", () => {
		const state = gameWith(calm);
		expect(activePlayer(state).id).toBe(0);
		const afterP1 = endTurn(rollDiceAndMove(state).state);
		expect(afterP1.currentPlayerIndex).toBe(1);
		expect(afterP1.turnCount).toBe(1);
		expect(afterP1.phase).toBe("roll");
		const afterP2 = endTurn(rollDiceAndMove(afterP1).state);
		expect(afterP2.currentPlayerIndex).toBe(0);
		expect(afterP2.turnCount).toBe(2);
	});

	it("rotates 3 players", () => {
		const state = gameWith(calm, 3);
		let current = state;
		const seen = [activePlayer(current).id];
		for (let turn = 0; turn < 3; turn += 1) {
			current = endTurn(rollDiceAndMove(current).state);
			seen.push(activePlayer(current).id);
		}
		expect(seen).toEqual([0, 1, 2, 0]);
	});

	it("rotates 4 players", () => {
		const state = gameWith(calm, 4);
		let current = state;
		const seen = [activePlayer(current).id];
		for (let turn = 0; turn < 4; turn += 1) {
			current = endTurn(rollDiceAndMove(current).state);
			seen.push(activePlayer(current).id);
		}
		expect(seen).toEqual([0, 1, 2, 3, 0]);
	});

	it("grants no extra turn for doubles outside the Black Hole", () => {
		const state = gameWith([[4, 4]]);
		const rolled = rollDiceAndMove(state);
		expect(rolled.trace.isDoubles).toBe(true);
		expect(rolled.state.phase).toBe("resolved");
		// End Turn moves to the next player even after doubles.
		expect(endTurn(rolled.state).currentPlayerIndex).toBe(1);
	});
});

describe("phase guards and purity", () => {
	it("blocks rolling twice and ending before a roll", () => {
		const state = gameWith([[1, 2]]);
		const rolled = rollDiceAndMove(state);
		expect(() => rollDiceAndMove(rolled.state)).toThrow(/phase 'roll'/);
		expect(() => endTurn(state)).toThrow(/phase 'resolved'/);
		expect(() => payBlackHoleFuel(state)).toThrow(/not trapped/);
	});

	it("never mutates the input state", () => {
		const state = place(gameWith([[3, 4]]), 0, 20);
		const before = JSON.parse(JSON.stringify(state)) as GameState;
		rollDiceAndMove(state);
		expect(JSON.parse(JSON.stringify(state))).toEqual(before);
	});
});

describe("movement and Earth payout", () => {
	it("walks tile-by-tile and passes Wormhole Beta without warping", () => {
		// 20 + 3 → 23: steps through 21 (Beta) but only landing warps.
		const state = place(gameWith([[1, 2]]), 0, 20);
		const { trace } = rollDiceAndMove(state);
		expect(trace.path).toEqual([21, 22, 23]);
		expect(trace.warp).toBeNull();
		expect(trace.finalPos).toBe(23);
	});

	it("wraps 26 → 2 and pays the Mission Grant once", () => {
		const state = place(gameWith([[2, 2]]), 0, 26);
		const { state: after, trace } = rollDiceAndMove(state);
		expect(trace.path).toEqual([27, 0, 1, 2]);
		expect(trace.earthPayout).toBe(GO_CREDITS);
		expect(trace.finalPos).toBe(2);
		expect(activePlayer(after).pos).toBe(2);
		expect(activePlayer(after).credits).toBe(DEFAULT_STARTING_CREDITS + GO_CREDITS);
	});

	it("pays the grant when landing exactly on Earth", () => {
		const state = place(gameWith([[1, 1]]), 0, 26);
		const { state: after, trace } = rollDiceAndMove(state);
		expect(trace.finalPos).toBe(0);
		expect(trace.earthPayout).toBe(GO_CREDITS);
		expect(activePlayer(after).credits).toBe(DEFAULT_STARTING_CREDITS + GO_CREDITS);
	});

	it("does not pay when Earth is not passed", () => {
		const state = place(gameWith([[1, 2]]), 0, 1);
		const { state: after, trace } = rollDiceAndMove(state);
		expect(trace.earthPayout).toBe(0);
		expect(trace.finalPos).toBe(4);
		expect(activePlayer(after).credits).toBe(DEFAULT_STARTING_CREDITS);
	});
});

describe("wormholes", () => {
	it("Alpha (7 → 21) warps forward 14 with no grant and no re-trigger", () => {
		const state = place(gameWith([[1, 1]]), 0, 5);
		const { state: after, trace } = rollDiceAndMove(state);
		expect(trace.path).toEqual([6, 7]);
		expect(trace.warp).toEqual({
			from: WORMHOLE_ALPHA_INDEX,
			to: WORMHOLE_BETA_INDEX,
			payout: 0,
		});
		expect(trace.earthPayout).toBe(0);
		expect(trace.finalPos).toBe(WORMHOLE_BETA_INDEX);
		expect(activePlayer(after).pos).toBe(WORMHOLE_BETA_INDEX);
		expect(activePlayer(after).credits).toBe(DEFAULT_STARTING_CREDITS);
	});

	it("Beta (21 → 7) warps across Earth and pays the grant once", () => {
		const state = place(gameWith([[1, 1]]), 0, 19);
		const { state: after, trace } = rollDiceAndMove(state);
		expect(trace.path).toEqual([20, 21]);
		expect(trace.warp).toEqual({
			from: WORMHOLE_BETA_INDEX,
			to: WORMHOLE_ALPHA_INDEX,
			payout: GO_CREDITS,
		});
		expect(trace.finalPos).toBe(WORMHOLE_ALPHA_INDEX);
		expect(activePlayer(after).pos).toBe(WORMHOLE_ALPHA_INDEX);
		expect(activePlayer(after).credits).toBe(DEFAULT_STARTING_CREDITS + GO_CREDITS);
	});

	it("passing Earth on the way to Alpha pays the grant, then warps", () => {
		// 23 + 12 = 35 → passes Earth (+200), lands on 7, warps to 21.
		const state = place(gameWith([[6, 6]]), 0, 23);
		const { state: after, trace } = rollDiceAndMove(state);
		expect(trace.earthPayout).toBe(GO_CREDITS);
		expect(trace.warp?.from).toBe(WORMHOLE_ALPHA_INDEX);
		expect(trace.finalPos).toBe(WORMHOLE_BETA_INDEX);
		expect(activePlayer(after).credits).toBe(DEFAULT_STARTING_CREDITS + GO_CREDITS);
	});

	it("never ping-pongs between the paired portals", () => {
		const cases: readonly (readonly [number, DicePair])[] = [
			[5, [1, 1]],
			[19, [1, 1]],
			[23, [6, 6]],
		];
		for (const [from, dice] of cases) {
			const { trace } = rollDiceAndMove(place(gameWith([dice]), 0, from));
			expect(trace.warp).not.toBeNull();
			// The warp settles exactly on the paired portal — never re-warps.
			expect(trace.finalPos).toBe(trace.warp?.to);
			expect(trace.warp?.to).not.toBe(trace.warp?.from);
		}
	});
});

describe("black hole", () => {
	it("traps a ship landing on 14", () => {
		const state = place(gameWith([[1, 1]]), 0, 12);
		const { state: after, trace } = rollDiceAndMove(state);
		expect(trace.captured).toBe(true);
		expect(trace.finalPos).toBe(BLACKHOLE_INDEX);
		expect(activePlayer(after).inBlackHole).toBe(true);
		expect(activePlayer(after).blackHoleTurns).toBe(0);
	});

	it("a miss stays trapped and counts the failed turn", () => {
		const state = trap(place(gameWith([[1, 2]]), 0, BLACKHOLE_INDEX), 0);
		const { state: after, trace } = rollDiceAndMove(state);
		expect(trace.path).toEqual([]);
		expect(trace.escape).toBeNull();
		expect(trace.finalPos).toBe(BLACKHOLE_INDEX);
		expect(activePlayer(after).inBlackHole).toBe(true);
		expect(activePlayer(after).blackHoleTurns).toBe(1);
		expect(activePlayer(after).credits).toBe(DEFAULT_STARTING_CREDITS);
	});

	it("doubles escape frees the ship and flies the roll", () => {
		const state = trap(place(gameWith([[3, 3]]), 0, BLACKHOLE_INDEX), 0);
		const { state: after, trace } = rollDiceAndMove(state);
		expect(trace.escape).toEqual({ kind: "doubles", from: BLACKHOLE_INDEX });
		expect(trace.path).toEqual([15, 16, 17, 18, 19, 20]);
		expect(trace.finalPos).toBe(20);
		expect(activePlayer(after).inBlackHole).toBe(false);
		expect(activePlayer(after).blackHoleTurns).toBe(0);
		expect(activePlayer(after).pos).toBe(20);
	});

	it("doubles escape from the Black Hole can never re-land on a portal (parity)", () => {
		// Escape moves are doubles (even sums); portals sit at odd offsets 7/21,
		// so 14 + doubles can never re-trigger a warp or re-capture.
		const doubles: DicePair[] = [
			[1, 1],
			[2, 2],
			[3, 3],
			[4, 4],
			[5, 5],
			[6, 6],
		];
		for (const dice of doubles) {
			const state = trap(place(gameWith([dice]), 0, BLACKHOLE_INDEX), 0);
			const { trace } = rollDiceAndMove(state);
			expect(trace.escape?.kind).toBe("doubles");
			expect([WORMHOLE_ALPHA_INDEX, BLACKHOLE_INDEX, WORMHOLE_BETA_INDEX]).not.toContain(
				trace.finalPos,
			);
			expect(trace.warp).toBeNull();
			expect(trace.captured).toBe(false);
		}
	});

	it("auto-burns fuel on the third consecutive miss", () => {
		const trapped = trap(place(gameWith([[2, 3]]), 0, BLACKHOLE_INDEX), 0);
		const state: GameState = {
			...trapped,
			players: trapped.players.map((player, i) =>
				i === 0 ? { ...player, blackHoleTurns: 2 } : player,
			),
		};
		const { state: after, trace } = rollDiceAndMove(state);
		expect(trace.escape).toEqual({ kind: "auto-fuel", from: BLACKHOLE_INDEX });
		expect(trace.path).toEqual([]);
		expect(activePlayer(after).inBlackHole).toBe(false);
		expect(activePlayer(after).blackHoleTurns).toBe(0);
		expect(activePlayer(after).credits).toBe(DEFAULT_STARTING_CREDITS - FUEL_COST);
		// The failed attempt consumed the turn: ship rests at 14.
		expect(activePlayer(after).pos).toBe(BLACKHOLE_INDEX);
	});

	it("runs the full trap → miss → miss → auto-pay → free roll sequence", () => {
		const dice: DicePair[] = [
			[1, 1], // P0: 12 → 14, captured.
			[1, 2], // P1: calm.
			[1, 2], // P0 trapped miss 1 (turns = 1).
			[1, 2], // P1: calm.
			[1, 2], // P0 trapped miss 2 (turns = 2).
			[1, 2], // P1: calm.
			[1, 2], // P0 trapped miss 3 → auto-pay, freed at 14.
			[1, 2], // P1: calm.
			[1, 2], // P0 free turn: 14 → 17.
		];
		let state = place(gameWith(dice), 0, 12);
		state = rollDiceAndMove(state).state;
		expect(activePlayer(state).inBlackHole).toBe(true);
		state = endTurn(state); // → P1
		state = endTurn(rollDiceAndMove(state).state); // P1 calm → P0
		state = rollDiceAndMove(state).state; // miss 1
		expect(activePlayer(state).blackHoleTurns).toBe(1);
		state = endTurn(state); // P0 resolved → P1
		state = endTurn(rollDiceAndMove(state).state); // P1 calm → P0
		state = rollDiceAndMove(state).state; // miss 2
		expect(activePlayer(state).blackHoleTurns).toBe(2);
		state = endTurn(state); // P0 resolved → P1
		state = endTurn(rollDiceAndMove(state).state); // P1 calm → P0
		state = rollDiceAndMove(state).state; // miss 3 → auto-pay
		expect(activePlayer(state).inBlackHole).toBe(false);
		expect(activePlayer(state).blackHoleTurns).toBe(0);
		expect(activePlayer(state).credits).toBe(DEFAULT_STARTING_CREDITS - FUEL_COST);
		expect(activePlayer(state).pos).toBe(BLACKHOLE_INDEX);
		state = endTurn(state); // P0 resolved → P1
		state = endTurn(rollDiceAndMove(state).state); // P1 calm → P0
		state = rollDiceAndMove(state).state; // free turn from 14
		expect(activePlayer(state).pos).toBe(17);
		expect(activePlayer(state).inBlackHole).toBe(false);
	});

	it("voluntary fuel burn escapes and allows a normal roll the same turn", () => {
		const state = trap(place(gameWith([[2, 3]]), 0, BLACKHOLE_INDEX), 0);
		const paid = payBlackHoleFuel(state);
		expect(activePlayer(paid).inBlackHole).toBe(false);
		expect(activePlayer(paid).blackHoleTurns).toBe(0);
		expect(activePlayer(paid).credits).toBe(DEFAULT_STARTING_CREDITS - FUEL_COST);
		const { state: after, trace } = rollDiceAndMove(paid);
		expect(trace.escape).toBeNull();
		expect(trace.finalPos).toBe(19); // 14 + 5, no special landing
		expect(activePlayer(after).pos).toBe(19);
	});

	it("blocks voluntary fuel when not trapped or after the roll", () => {
		const state = gameWith([[1, 2]]);
		expect(() => payBlackHoleFuel(state)).toThrow(/not trapped/);
		const resolved = rollDiceAndMove(state);
		expect(() => payBlackHoleFuel(resolved.state)).toThrow(/phase 'roll'/);
	});
});

describe("board invariants", () => {
	it("has 28 canonical spaces with corners at 0/7/14/21", () => {
		expect(BOARD).toHaveLength(BOARD_SIZE);
		for (let index = 0; index < BOARD_SIZE; index += 1) {
			expect(BOARD[index]?.index).toBe(index);
		}
		expect(BOARD[0]?.kind).toBe("earth");
		expect(BOARD[7]?.kind).toBe("wormhole");
		expect(BOARD[14]?.kind).toBe("blackhole");
		expect(BOARD[21]?.kind).toBe("wormhole");
		expect(BOARD[0]?.corner).toBe(true);
		expect(BOARD[7]?.corner).toBe(true);
		expect(BOARD[14]?.corner).toBe(true);
		expect(BOARD[21]?.corner).toBe(true);
	});

	it("pairs the wormholes with a 14-space forward warp", () => {
		const alpha = BOARD[WORMHOLE_ALPHA_INDEX];
		const beta = BOARD[WORMHOLE_BETA_INDEX];
		if (alpha?.kind !== "wormhole" || beta?.kind !== "wormhole") {
			throw new Error("corner spaces must be wormholes");
		}
		expect(alpha.warpTo).toBe(WORMHOLE_BETA_INDEX);
		expect(beta.warpTo).toBe(WORMHOLE_ALPHA_INDEX);
		expect((WORMHOLE_BETA_INDEX - WORMHOLE_ALPHA_INDEX + BOARD_SIZE) % BOARD_SIZE).toBe(14);
		expect(beta.warpGrantsEarth).toBe(true);
		expect(alpha.warpGrantsEarth).toBe(false);
	});
});
