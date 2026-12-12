import { describe, expect, it } from "vitest";
import { EARTH_PAYOUT } from "./board";
import {
	BLACK_HOLE_AUTO_PAY_TURN,
	createGame,
	endTurn,
	FUEL_COST,
	getActivePlayer,
	payFuel,
	rollDiceAndMove,
	STARTING_CREDITS,
} from "./game";
import type { GameState, Rng } from "./types";

/** Deterministic die-pair RNG: consumes two rng() calls per roll. */
function dice(d1: number, d2: number): Rng {
	const values = [(d1 - 1) / 6 + 0.01, (d2 - 1) / 6 + 0.01];
	let call = 0;
	return () => values[call++ % values.length];
}

function place(
	state: GameState,
	current: { position: number; inBlackHole?: boolean; blackHoleTurns?: number },
): GameState {
	const players = state.players.map((p, i) => {
		if (i !== state.currentPlayerIndex) return { ...p };
		return {
			...p,
			position: current.position,
			inBlackHole: current.inBlackHole ?? false,
			blackHoleTurns: current.blackHoleTurns ?? 0,
		};
	});
	return { ...state, players };
}

describe("createGame", () => {
	it("creates 2 players at Earth with starting credits", () => {
		const state = createGame(2);
		expect(state.players).toHaveLength(2);
		for (const p of state.players) {
			expect(p.position).toBe(0);
			expect(p.credits).toBe(STARTING_CREDITS);
			expect(p.inBlackHole).toBe(false);
			expect(p.blackHoleTurns).toBe(0);
			expect(p.eliminated).toBe(false);
		}
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.turn).toBe(1);
		expect(state.lastRoll).toBeNull();
		expect(state.log).toHaveLength(1);
	});

	it("creates 3 players and 4 players", () => {
		expect(createGame(3).players).toHaveLength(3);
		expect(createGame(4).players).toHaveLength(4);
	});

	it("rejects unsupported player counts", () => {
		// @ts-expect-error — runtime guard for out-of-range input
		expect(() => createGame(1)).toThrow();
		// @ts-expect-error — runtime guard for out-of-range input
		expect(() => createGame(5)).toThrow();
	});
});

describe("turn rotation", () => {
	it("rotates 2 players 0 → 1 → 0", () => {
		let state = createGame(2);
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(1);
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(0);
	});

	it("rotates 3 players 0 → 1 → 2 → 0", () => {
		let state = createGame(3);
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(1);
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(2);
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(0);
	});

	it("rotates 4 players 0 → 1 → 2 → 3 → 0", () => {
		let state = createGame(4);
		for (const expected of [1, 2, 3, 0]) {
			state = endTurn(state);
			expect(state.currentPlayerIndex).toBe(expected);
		}
	});

	it("increments the turn counter", () => {
		const state = endTurn(createGame(2));
		expect(state.turn).toBe(2);
	});

	it("skips eliminated players", () => {
		let state = createGame(3);
		const players = state.players.map((p, i) => (i === 1 ? { ...p, eliminated: true } : p));
		state = { ...state, players };
		state = endTurn(state); // 0 → 2 (player 1 eliminated)
		expect(state.currentPlayerIndex).toBe(2);
		state = endTurn(state); // 2 → 0
		expect(state.currentPlayerIndex).toBe(0);
	});
});

describe("movement and wrap-around", () => {
	it("advances a player clockwise across the board boundary", () => {
		// Player at 26 rolls 4 → lands on 2, passing Earth.
		const state = place(createGame(2), { position: 26 });
		const next = rollDiceAndMove(state, dice(2, 2));
		const active = getActivePlayer(next);
		expect(active.position).toBe(2);
		expect(active.credits).toBe(STARTING_CREDITS + EARTH_PAYOUT);
	});

	it("lands exactly on Earth and collects the Mission Grant", () => {
		const state = place(createGame(2), { position: 25 });
		const next = rollDiceAndMove(state, dice(1, 2)); // 3 → 25 + 3 = 28
		const active = getActivePlayer(next);
		expect(active.position).toBe(0);
		expect(active.credits).toBe(STARTING_CREDITS + EARTH_PAYOUT);
	});

	it("does not award payouts when the move stays inside the board", () => {
		const state = place(createGame(2), { position: 3 });
		const next = rollDiceAndMove(state, dice(1, 1)); // 3 + 2 = 5
		expect(getActivePlayer(next).position).toBe(5);
		expect(getActivePlayer(next).credits).toBe(STARTING_CREDITS);
	});

	it("records the dice roll in state and the log", () => {
		const next = rollDiceAndMove(createGame(2), dice(4, 5));
		expect(next.lastRoll).toEqual({ d1: 4, d2: 5 });
		expect(next.log.some((e) => e.text.includes("4 + 5"))).toBe(true);
	});
});

describe("wormholes", () => {
	it("warps from Wormhole Alpha (7) to Wormhole Beta (21) without Earth payout", () => {
		// Land on 7 by rolling 5 from 2.
		const state = place(createGame(2), { position: 2 });
		const next = rollDiceAndMove(state, dice(2, 3));
		const active = getActivePlayer(next);
		expect(active.position).toBe(21);
		expect(active.credits).toBe(STARTING_CREDITS);
		expect(next.log.some((e) => e.text.includes("warped through Wormhole Alpha"))).toBe(true);
	});

	it("warps from Wormhole Beta (21) to Wormhole Alpha (7), collecting Earth payout", () => {
		// Land on 21 by rolling 5 from 16.
		const state = place(createGame(2), { position: 16 });
		const next = rollDiceAndMove(state, dice(2, 3));
		const active = getActivePlayer(next);
		expect(active.position).toBe(7);
		expect(active.credits).toBe(STARTING_CREDITS + EARTH_PAYOUT);
		expect(next.log.some((e) => e.text.includes("warped through Wormhole Beta"))).toBe(true);
	});

	it("does not chain wormholes (lands at destination, no double warp)", () => {
		// Land on 21 → warp to 7; landing on 7 must NOT re-trigger the warp.
		const state = place(createGame(2), { position: 16 });
		const next = rollDiceAndMove(state, dice(2, 3));
		const active = getActivePlayer(next);
		expect(active.position).toBe(7);
		// Exactly one warp line logged, not two.
		const warps = next.log.filter((e) => e.text.includes("warped through"));
		expect(warps).toHaveLength(1);
	});
});

describe("Black Hole", () => {
	it("traps a player who lands on the Black Hole", () => {
		// Land on 14 by rolling 4 from 10.
		const state = place(createGame(2), { position: 10 });
		const next = rollDiceAndMove(state, dice(2, 2));
		const active = getActivePlayer(next);
		expect(active.position).toBe(14);
		expect(active.inBlackHole).toBe(true);
		expect(active.blackHoleTurns).toBe(0);
	});

	it("keeps a trapped player in place with no doubles", () => {
		const state = place(createGame(2), {
			position: 14,
			inBlackHole: true,
			blackHoleTurns: 1,
		});
		const next = rollDiceAndMove(state, dice(2, 3));
		const active = getActivePlayer(next);
		expect(active.position).toBe(14);
		expect(active.inBlackHole).toBe(true);
		expect(active.blackHoleTurns).toBe(2);
		expect(active.credits).toBe(STARTING_CREDITS);
	});

	it("frees a trapped player by rolling doubles and moves them", () => {
		const state = place(createGame(2), {
			position: 14,
			inBlackHole: true,
			blackHoleTurns: 1,
		});
		const next = rollDiceAndMove(state, dice(3, 3));
		const active = getActivePlayer(next);
		expect(active.inBlackHole).toBe(false);
		expect(active.blackHoleTurns).toBe(0);
		expect(active.position).toBe(20); // 14 + 6
	});

	it("auto-pays fuel on the third trapped turn when doubles are missed", () => {
		const state = place(createGame(2), {
			position: 14,
			inBlackHole: true,
			blackHoleTurns: BLACK_HOLE_AUTO_PAY_TURN - 1,
		});
		const next = rollDiceAndMove(state, dice(1, 2)); // non-doubles → turn 3
		const active = getActivePlayer(next);
		expect(active.inBlackHole).toBe(false);
		expect(active.blackHoleTurns).toBe(0);
		expect(active.credits).toBe(STARTING_CREDITS - FUEL_COST);
		expect(next.log.some((e) => e.text.includes(`auto-paid ${FUEL_COST} CR`))).toBe(true);
	});

	it("lets a trapped player pay fuel to escape (payFuel)", () => {
		const state = place(createGame(2), {
			position: 14,
			inBlackHole: true,
			blackHoleTurns: 1,
		});
		const next = payFuel(state);
		const active = getActivePlayer(next);
		expect(active.inBlackHole).toBe(false);
		expect(active.blackHoleTurns).toBe(0);
		expect(active.credits).toBe(STARTING_CREDITS - FUEL_COST);
		// Escape moves no one — the player stays at the space.
		expect(active.position).toBe(14);
	});

	it("payFuel is a no-op for untrapped players", () => {
		const state = place(createGame(2), { position: 0 });
		expect(payFuel(state)).toBe(state);
	});
});

describe("engine purity", () => {
	it("does not mutate the input state", () => {
		const state = createGame(2);
		const snapshot = JSON.parse(JSON.stringify(state));
		rollDiceAndMove(state, dice(2, 2));
		expect(state).toEqual(snapshot);
	});

	it("throws when rolling for an eliminated player", () => {
		const state = createGame(2);
		const players = state.players.map((p, i) =>
			i === state.currentPlayerIndex ? { ...p, eliminated: true } : p,
		);
		const trapped = { ...state, players };
		expect(() => rollDiceAndMove(trapped, dice(1, 1))).toThrow();
	});
});
