import { describe, expect, it } from "vitest";
import {
	AUTO_ESCAPE_TURNS,
	createGame,
	type DieRoller,
	endTurn,
	FUEL_COST,
	MISSION_GRANT,
	payBlackHoleFuel,
	rollDiceAndMove,
	STARTING_CREDITS,
	WORMHOLE_WARP,
} from "./game";
import type { GameState } from "./types";

/** Deterministic die roller that returns the provided values in order. */
function roller(...values: number[]): DieRoller {
	let cursor = 0;
	return () => {
		const value = values[cursor];
		cursor += 1;
		if (value === undefined) {
			throw new Error("Die roller exhausted its scripted values.");
		}
		return value;
	};
}

/** Roll a specific (die1, die2) pair for the active player. */
function roll(state: GameState, die1: number, die2: number): GameState {
	return rollDiceAndMove(state, roller(die1, die2));
}

/** Place a player at a board index without triggering any movement effects. */
function place(state: GameState, playerIndex: number, position: number): GameState {
	const next = structuredClone(state);
	next.players[playerIndex].position = position;
	return next;
}

/** Trap player 0 in the Black Hole (Space 14) for Black Hole scenario tests. */
function trappedAtBlackHole(): GameState {
	const state = place(createGame(2), 0, 14);
	state.players[0].inBlackHole = true;
	return state;
}

/**
 * Burn one of the trapped player's turns: they fail to escape, the opponent
 * plays a neutral non-doubles turn, and control returns to player 0.
 */
function burnTrappedTurn(state: GameState, failDice: [number, number]): GameState {
	const afterFail = roll(state, ...failDice);
	expect(afterFail.players[0].inBlackHole).toBe(true);
	return endTurn(roll(endTurn(afterFail), 1, 2)); // P1 plays neutrally (1+2=3, no specials)
}

describe("createGame", () => {
	it.each([2, 3, 4] as const)("initializes a %i-player game at Earth", (count) => {
		const state = createGame(count);
		expect(state.playerCount).toBe(count);
		expect(state.players).toHaveLength(count);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.turnNumber).toBe(1);
		expect(state.phase).toBe("roll");
		expect(state.dice).toBeNull();
		for (const player of state.players) {
			expect(player.position).toBe(0);
			expect(player.credits).toBe(STARTING_CREDITS);
			expect(player.inBlackHole).toBe(false);
			expect(player.blackHoleTurns).toBe(0);
		}
		expect(state.players.map((p) => p.color)).toEqual(
			["cyan", "amber", "fuchsia", "emerald"].slice(0, count),
		);
	});

	it("rejects unsupported player counts", () => {
		expect(() => createGame(1 as unknown as 2)).toThrowError(/Unsupported player count/);
		expect(() => createGame(5 as unknown as 2)).toThrowError(/Unsupported player count/);
	});
});

describe("rollDiceAndMove — basic movement", () => {
	it("advances the active player clockwise and ends the roll phase", () => {
		const state = roll(createGame(2), 1, 2);
		expect(state.players[0].position).toBe(3); // Andromeda, no special effect
		expect(state.players[0].credits).toBe(STARTING_CREDITS);
		expect(state.phase).toBe("end");
		expect(state.dice).toEqual({ die1: 1, die2: 2, total: 3, isDoubles: false });
	});

	it("never mutates the input state (pure transition)", () => {
		const state = createGame(2);
		const snapshot = structuredClone(state);
		roll(state, 3, 4);
		expect(state).toEqual(snapshot);
	});

	it("rejects invalid die values", () => {
		expect(() => roll(createGame(2), 0, 3)).toThrowError(/invalid first value/);
		expect(() => roll(createGame(2), 3, 7)).toThrowError(/invalid second value/);
		expect(() => roll(createGame(2), 2.5, 3)).toThrowError(/invalid first value/);
	});

	it("rejects rolling twice in the same turn", () => {
		const state = roll(createGame(2), 1, 1);
		expect(() => roll(state, 2, 2)).toThrowError(/already been resolved/);
	});
});

describe("Earth (GO) — wrap-around payouts", () => {
	it("pays the Mission Grant when wrapping from 26 past Earth to 2", () => {
		const state = roll(place(createGame(2), 0, 26), 1, 3); // total 4 → (26+4)%28 = 2
		expect(state.players[0].position).toBe(2);
		expect(state.players[0].credits).toBe(STARTING_CREDITS + MISSION_GRANT);
		expect(state.log.join("\n")).toContain("passed Earth");
	});

	it("pays the Mission Grant when landing exactly on Earth from 26", () => {
		const state = roll(place(createGame(2), 0, 26), 1, 1); // total 2 → lands on 0
		expect(state.players[0].position).toBe(0);
		expect(state.players[0].credits).toBe(STARTING_CREDITS + MISSION_GRANT);
	});

	it("does not pay the grant for moves that do not wrap", () => {
		const state = roll(place(createGame(2), 0, 20), 2, 2); // 20 → 24 Triangulum (no wrap, no card)
		expect(state.players[0].position).toBe(24);
		expect(state.players[0].credits).toBe(STARTING_CREDITS);
	});
});

describe("Wormholes", () => {
	it("warps Wormhole Alpha (7) forward 14 spaces to Wormhole Beta (21) without a grant", () => {
		const state = roll(place(createGame(2), 0, 5), 1, 1); // total 2 → lands on 7 → warps to 21
		expect(state.players[0].position).toBe(21);
		expect(state.players[0].credits).toBe(STARTING_CREDITS); // no Earth wrap on 7 → 21
		expect(state.log.join("\n")).toContain("warped 14 spaces to Wormhole Beta");
	});

	it("warps Wormhole Beta (21) forward 14 spaces to Wormhole Alpha (7) with the Mission Grant", () => {
		const state = roll(place(createGame(2), 0, 19), 1, 1); // total 2 → lands on 21 → warps to 7
		expect(state.players[0].position).toBe(7);
		expect(state.players[0].credits).toBe(STARTING_CREDITS + MISSION_GRANT); // 21+14 = 35 passes Earth
	});

	it("does not chain-warp: a wormhole destination never warps again", () => {
		// 19 + 2 → lands on 21 → warps to 7 → must STAY at 7 (no warp back to 21).
		const state = roll(place(createGame(2), 0, 19), 1, 1);
		expect(state.players[0].position).toBe(7);
	});

	it("exposes the 14-space warp distance as a constant", () => {
		expect(WORMHOLE_WARP).toBe(14);
	});
});

describe("Black Hole", () => {
	it("traps a ship that lands on Space 14", () => {
		const state = roll(place(createGame(2), 0, 12), 1, 1); // total 2 → lands on 14
		expect(state.players[0].position).toBe(14);
		expect(state.players[0].inBlackHole).toBe(true);
		expect(state.players[0].blackHoleTurns).toBe(0);
		expect(state.phase).toBe("end");
	});

	it("stays trapped on a non-doubles roll and counts the attempt", () => {
		const state = roll(trappedAtBlackHole(), 2, 5); // not doubles
		expect(state.players[0].inBlackHole).toBe(true);
		expect(state.players[0].blackHoleTurns).toBe(1);
		expect(state.players[0].position).toBe(14); // did not move
		expect(state.phase).toBe("end");
	});

	it("frees and moves the ship on a doubles roll", () => {
		const state = roll(trappedAtBlackHole(), 1, 1); // doubles, total 2 → 14 + 2 = 16
		expect(state.players[0].inBlackHole).toBe(false);
		expect(state.players[0].blackHoleTurns).toBe(0);
		expect(state.players[0].position).toBe(16);
		expect(state.players[0].credits).toBe(STARTING_CREDITS);
	});

	it("can escape into a wormhole and still warp exactly once", () => {
		// Pay fuel, then roll 3+4=7 → 14 + 7 = 21 → wormhole warps to 7 (+200 grant).
		let state = payBlackHoleFuel(trappedAtBlackHole());
		state = roll(state, 3, 4); // 14 + 7 = 21 → warp to 7
		expect(state.players[0].position).toBe(7);
		expect(state.players[0].credits).toBe(STARTING_CREDITS - FUEL_COST + MISSION_GRANT);
	});

	it(`auto-pays fuel after ${AUTO_ESCAPE_TURNS} failed escape attempts`, () => {
		let state = trappedAtBlackHole();
		state = burnTrappedTurn(state, [2, 3]); // attempt 1
		state = burnTrappedTurn(state, [4, 5]); // attempt 2
		expect(state.players[0].blackHoleTurns).toBe(2);
		state = roll(state, 2, 4); // attempt 3 → forced fuel payment
		expect(state.players[0].inBlackHole).toBe(false);
		expect(state.players[0].blackHoleTurns).toBe(0); // reset after forced escape
		expect(state.players[0].credits).toBe(STARTING_CREDITS - FUEL_COST);
		expect(state.players[0].position).toBe(14); // stayed put, drift free
	});

	it("allows paying fuel manually, then rolling and moving the same turn", () => {
		let state = payBlackHoleFuel(trappedAtBlackHole());
		expect(state.players[0].inBlackHole).toBe(false);
		expect(state.players[0].credits).toBe(STARTING_CREDITS - FUEL_COST);
		expect(state.phase).toBe("roll"); // can still roll this turn
		state = roll(state, 1, 2); // 14 + 3 = 17 (Sombrero, no card draw)
		expect(state.players[0].position).toBe(17);
		expect(state.players[0].inBlackHole).toBe(false);
	});

	it("rejects fuel payment when the player is not trapped", () => {
		expect(() => payBlackHoleFuel(createGame(2))).toThrowError(/not trapped/);
	});
});

describe("endTurn — rotation", () => {
	it("rotates a 2-player game and increments the round on wrap", () => {
		let state = roll(createGame(2), 1, 1);
		expect(state.currentPlayerIndex).toBe(0);
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(1);
		expect(state.turnNumber).toBe(1);
		expect(state.phase).toBe("roll");
		state = endTurn(roll(state, 2, 2));
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.turnNumber).toBe(2);
	});

	it("rotates a 3-player game through all players", () => {
		let state = roll(createGame(3), 1, 1);
		const seen = [state.currentPlayerIndex];
		for (let i = 0; i < 2; i++) {
			state = endTurn(state);
			seen.push(state.currentPlayerIndex);
			state = roll(state, 1, 1);
		}
		expect(seen).toEqual([0, 1, 2]);
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.turnNumber).toBe(2);
	});

	it("rotates a 4-player game through all players", () => {
		let state = roll(createGame(4), 2, 2);
		const seen = [state.currentPlayerIndex];
		for (let i = 0; i < 3; i++) {
			state = endTurn(state);
			seen.push(state.currentPlayerIndex);
			state = roll(state, 1, 2);
		}
		expect(seen).toEqual([0, 1, 2, 3]);
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.turnNumber).toBe(2);
	});

	it("rejects ending a turn before the roll is resolved", () => {
		expect(() => endTurn(createGame(2))).toThrowError(/not been resolved/);
	});
});

describe("lastMovement — visual movement reports", () => {
	it("records one step per travelled tile for a plain roll", () => {
		const state = roll(createGame(2), 1, 2); // 0 → 3
		expect(state.lastMovement).toEqual({
			playerId: 0,
			from: 0,
			steps: [
				{ tile: 1, warp: false },
				{ tile: 2, warp: false },
				{ tile: 3, warp: false },
			],
			warped: false,
			warpFrom: null,
			earthGrant: false,
			captured: false,
		});
	});

	it("records the wrapped path and flags the Earth grant", () => {
		const state = roll(place(createGame(2), 0, 26), 1, 3); // 26 → 2 past Earth
		expect(state.lastMovement?.from).toBe(26);
		expect(state.lastMovement?.steps.map((s) => s.tile)).toEqual([27, 0, 1, 2]);
		expect(state.lastMovement?.earthGrant).toBe(true);
		expect(state.lastMovement?.warped).toBe(false);
	});

	it("records a warp hop with its source when landing on Wormhole Alpha", () => {
		const state = roll(place(createGame(2), 0, 5), 1, 1); // 5 → 7 → warp 21
		expect(state.lastMovement?.from).toBe(5);
		expect(state.lastMovement?.steps).toEqual([
			{ tile: 6, warp: false },
			{ tile: 7, warp: false },
			{ tile: 21, warp: true },
		]);
		expect(state.lastMovement?.warped).toBe(true);
		expect(state.lastMovement?.warpFrom).toBe(7);
		expect(state.lastMovement?.earthGrant).toBe(false);
	});

	it("flags the Earth grant when a warp from 21 to 7 passes GO", () => {
		const state = roll(place(createGame(2), 0, 19), 1, 1); // 19 → 21 → warp 7
		expect(state.lastMovement?.earthGrant).toBe(true);
		expect(state.lastMovement?.warpFrom).toBe(21);
		expect(state.lastMovement?.steps.at(-1)).toEqual({ tile: 7, warp: true });
	});

	it("flags a Black Hole capture on the landing tile", () => {
		const state = roll(place(createGame(2), 0, 12), 1, 1); // 12 → 14
		expect(state.lastMovement?.captured).toBe(true);
		expect(state.lastMovement?.steps.at(-1)).toEqual({ tile: 14, warp: false });
	});

	it("stays null when a trapped roll moves nothing", () => {
		const state = roll(trappedAtBlackHole(), 2, 3); // failed escape: no movement
		expect(state.lastMovement).toBeNull();
	});

	it("records backward card movement as descending tiles", () => {
		const state = place(createGame(2), 0, 2);
		state.decks.anomaly = { drawPile: ["dark-matter-wake"], discardPile: [] };
		const moved = roll(state, 1, 1); // 2 → 4 (card) → back 3 → 1
		expect(moved.players[0].position).toBe(1);
		expect(moved.lastMovement?.from).toBe(2);
		expect(moved.lastMovement?.steps.map((s) => s.tile)).toEqual([3, 4, 3, 2, 1]);
		expect(moved.lastMovement?.earthGrant).toBe(false);
	});

	it("never mutates a previous state's movement report (clone isolation)", () => {
		const first = roll(createGame(2), 1, 2);
		const firstReport = structuredClone(first.lastMovement);
		const second = roll(endTurn(first), 2, 2); // P1 moves; P0's report must survive
		expect(first.lastMovement).toEqual(firstReport);
		expect(second.lastMovement?.playerId).toBe(1);
	});
});
