import { describe, expect, it } from "vitest";
import { BOARD_SIZE } from "./board";
import {
	BLACKHOLE_AUTO_PAY_TURNS,
	createGame,
	EARTH_GRANT,
	endTurn,
	FUEL_COST,
	rollDiceAndMove,
	STARTING_CREDITS,
	wrap,
} from "./game";
import type { GameState, Rng } from "./types";

/** Deterministic RNG producing the given die faces in order (cycling). */
function rngFromFaces(faces: number[]): Rng {
	let i = 0;
	return () => {
		const face = faces[i % faces.length] ?? 1;
		i += 1;
		return (face - 0.5) / 6;
	};
}

function roll(state: GameState, d1: number, d2: number) {
	return rollDiceAndMove(state, rngFromFaces([d1, d2]));
}

/** Roll and advance the turn so consecutive rolls stay legal. */
function rollAndEnd(state: GameState, d1: number, d2: number): GameState {
	return endTurn(roll(state, d1, d2).state);
}

/** Hand off from the trapped player's roll: end their turn, play the opponent, return to p1. */
function opponentTurn(stateAfterP1Roll: GameState, d1: number, d2: number): GameState {
	return rollAndEnd(endTurn(stateAfterP1Roll), d1, d2);
}

/** Trap p1 on space 14 and hand the turn back after the opponent plays. */
function trapP1(state: GameState): GameState {
	return opponentTurn(roll(state, 2, 2).state, 1, 1);
}

/** Snapshot for immutability assertions (state is flat enough for structuredClone). */
function snapshot(state: GameState): GameState {
	return structuredClone(state);
}

function withPosition(state: GameState, playerId: string, position: number): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === playerId ? { ...p, position } : p)),
	};
}

describe("createGame", () => {
	it.each([2, 3, 4])("initializes a %i-player match on Earth", (count) => {
		const state = createGame(count);
		expect(state.players).toHaveLength(count);
		expect(state.turnNumber).toBe(1);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.phase).toBe("awaiting-roll");
		for (const player of state.players) {
			expect(player.position).toBe(0);
			expect(player.credits).toBe(STARTING_CREDITS);
			expect(player.inBlackHole).toBe(false);
			expect(player.eliminated).toBe(false);
		}
		expect(new Set(state.players.map((p) => p.hull)).size).toBe(count);
	});

	it.each([0, 1, 5, -2])("rejects invalid player count %i", (count) => {
		expect(() => createGame(count)).toThrow(/Invalid player count/);
	});
});

describe("turn rotation", () => {
	it("rotates across 2 players", () => {
		let state = createGame(2);
		state = roll(state, 2, 3).state;
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(1);
		state = roll(state, 1, 1).state;
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.turnNumber).toBe(3);
		expect(state.phase).toBe("awaiting-roll");
	});

	it("rotates across 3 players", () => {
		let state = createGame(3);
		for (let turn = 1; turn <= 6; turn += 1) {
			expect(state.currentPlayerIndex).toBe((turn - 1) % 3);
			state = endTurn(roll(state, 2, 4).state);
		}
		expect(state.turnNumber).toBe(7);
	});

	it("rotates across 4 players", () => {
		let state = createGame(4);
		for (let turn = 1; turn <= 8; turn += 1) {
			expect(state.currentPlayerIndex).toBe((turn - 1) % 4);
			state = endTurn(roll(state, 3, 2).state);
		}
	});

	it("skips eliminated players when advancing", () => {
		const state = withPosition(createGame(3), "p2", 5);
		const eliminated = {
			...state,
			players: state.players.map((p) => (p.id === "p2" ? { ...p, eliminated: true } : p)),
		};
		const afterRoll = roll(eliminated, 1, 2).state;
		const next = endTurn(afterRoll);
		expect(next.currentPlayerIndex).toBe(2);
		const wrapped = endTurn(roll(next, 1, 1).state);
		expect(wrapped.currentPlayerIndex).toBe(0);
	});

	it("rejects rolls outside the awaiting-roll phase", () => {
		const state = roll(createGame(2), 2, 3).state;
		expect(() => rollDiceAndMove(state, rngFromFaces([1, 1]))).toThrow(/Invalid phase/);
	});

	it("rejects endTurn outside the awaiting-end phase", () => {
		expect(() => endTurn(createGame(2))).toThrow(/Invalid phase/);
	});
});

describe("movement & Earth grant", () => {
	it("advances clockwise by the dice total", () => {
		const { state, result } = roll(createGame(2), 2, 2);
		expect(result.dice.total).toBe(4);
		expect(result.path).toEqual([1, 2, 3, 4]);
		expect(state.players[0]?.position).toBe(4);
	});

	it("wraps around from space 26 to space 2 and pays the Earth grant", () => {
		const state = withPosition(createGame(2), "p1", 26);
		const { state: next, result } = roll(state, 2, 2);
		expect(result.path).toEqual([27, 0, 1, 2]);
		expect(next.players[0]?.position).toBe(2);
		expect(next.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(result.creditsDelta).toBe(EARTH_GRANT);
		expect(result.events).toContainEqual({ type: "earth-grant", amount: EARTH_GRANT });
	});

	it("pays the grant when landing exactly on Earth", () => {
		const state = withPosition(createGame(2), "p1", 26);
		const { state: next, result } = roll(state, 1, 1);
		expect(next.players[0]?.position).toBe(0);
		expect(next.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
		expect(result.events.filter((e) => e.type === "earth-grant")).toHaveLength(1);
	});

	it("never pays a grant for a roll that does not cross Earth", () => {
		const { state: next, result } = roll(createGame(2), 2, 3);
		expect(next.players[0]?.credits).toBe(STARTING_CREDITS);
		expect(result.creditsDelta).toBe(0);
		expect(result.events.some((e) => e.type === "earth-grant")).toBe(false);
	});
});

describe("wormholes", () => {
	it("warps Alpha (7) forward to Beta (21) without an Earth grant", () => {
		const { state, result } = roll(createGame(2), 3, 4); // lands on 7
		expect(state.players[0]?.position).toBe(21);
		expect(result.landed).toBe(21);
		expect(result.events).toContainEqual({ type: "wormhole-warp", from: 7, to: 21 });
		expect(result.creditsDelta).toBe(0);
	});

	it("warps Beta (21) forward to Alpha (7) with exactly one Earth grant", () => {
		const state = withPosition(createGame(2), "p1", 14);
		const { state: next, result } = roll(state, 3, 4); // 14 + 7 = 21
		expect(next.players[0]?.position).toBe(7);
		expect(result.landed).toBe(7);
		expect(result.events).toContainEqual({ type: "wormhole-warp", from: 21, to: 7 });
		expect(result.events.filter((e) => e.type === "earth-grant")).toHaveLength(1);
		expect(next.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
	});

	it("never chains warps: a warp destination is not re-evaluated", () => {
		// Landing on 7 warps to 21; 21 must NOT warp back to 7.
		const fromAlpha = roll(createGame(2), 3, 4);
		expect(fromAlpha.state.players[0]?.position).toBe(21);
		// Landing on 21 warps to 7; 7 must NOT warp onward to 21.
		const state = withPosition(createGame(2), "p1", 14);
		const fromBeta = roll(state, 3, 4);
		expect(fromBeta.state.players[0]?.position).toBe(7);
		expect(fromBeta.result.events.filter((e) => e.type === "wormhole-warp")).toHaveLength(1);
	});

	it("applies wrap rules after a warp-adjacent landing (27 + roll wraps to Earth)", () => {
		const state = withPosition(createGame(2), "p1", 27);
		const { state: next, result } = roll(state, 4, 4); // 27 + 8 = 35 → 7 → warp 21
		expect(result.path).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
		expect(next.players[0]?.position).toBe(21);
		expect(next.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
	});
});

describe("black hole", () => {
	it("traps a ship that lands on space 14", () => {
		const { state, result } = roll(createGame(2), 4, 3); // 0 + 7 → 7 → warp 21? no: 4+3=7 lands on wormhole
		expect(result.events.some((e) => e.type === "blackhole-capture")).toBe(false);
		const trap = roll(withPosition(createGame(2), "p1", 10), 2, 2); // 10 + 4 = 14
		expect(trap.state.players[0]?.inBlackHole).toBe(true);
		expect(trap.state.players[0]?.blackHoleTurns).toBe(0);
		expect(trap.result.events).toContainEqual({ type: "blackhole-capture" });
		expect(state).toBeDefined();
	});

	it("frees a trapped ship on doubles and moves it normally", () => {
		let state = withPosition(createGame(2), "p1", 10);
		state = trapP1(state); // trap at 14, turn cycles back to p1
		const { state: next, result } = roll(state, 3, 3); // doubles 6 → 20
		expect(next.players[0]?.inBlackHole).toBe(false);
		expect(next.players[0]?.position).toBe(20);
		expect(result.path).toEqual([15, 16, 17, 18, 19, 20]);
		expect(result.events).toContainEqual({ type: "blackhole-escape", method: "doubles" });
		expect(result.creditsDelta).toBe(0);
	});

	it("frees a trapped ship by paying fuel when credits allow", () => {
		let state = withPosition(createGame(2), "p1", 10);
		state = trapP1(state); // trap at 14
		const { state: next, result } = roll(state, 2, 4); // 14 + 6 = 20
		expect(next.players[0]?.inBlackHole).toBe(false);
		expect(next.players[0]?.credits).toBe(STARTING_CREDITS - FUEL_COST);
		expect(result.events).toContainEqual({ type: "blackhole-escape", method: "fuel" });
		expect(result.creditsDelta).toBe(-FUEL_COST);
	});

	it("stays trapped when credits are below the fuel cost", () => {
		let state = withPosition(createGame(2), "p1", 10);
		state = {
			...state,
			players: state.players.map((p) => (p.id === "p1" ? { ...p, credits: 20 } : p)),
		};
		state = trapP1(state); // trap at 14
		const { state: next, result } = roll(state, 2, 4); // not doubles, credits < 50
		expect(next.players[0]?.inBlackHole).toBe(true);
		expect(next.players[0]?.blackHoleTurns).toBe(1);
		expect(next.players[0]?.position).toBe(14);
		expect(next.players[0]?.credits).toBe(20);
		expect(result.path).toEqual([]);
		expect(result.events).toContainEqual({ type: "blackhole-stuck" });
	});

	it("auto-pays fuel on the third trapped turn, clamping credits at zero", () => {
		let state = withPosition(createGame(2), "p1", 10);
		state = {
			...state,
			players: state.players.map((p) => (p.id === "p1" ? { ...p, credits: 20 } : p)),
		};
		state = trapP1(state); // trap at 14
		state = opponentTurn(roll(state, 2, 4).state, 1, 2); // turn 1: stuck (20 < 50)
		expect(state.players[0]?.blackHoleTurns).toBe(1);
		state = opponentTurn(roll(state, 3, 5).state, 2, 1); // turn 2: stuck
		expect(state.players[0]?.blackHoleTurns).toBe(2);
		const { state: next, result } = roll(state, 2, 3); // turn 3: auto-pay, 14 + 5 = 19
		expect(result.events).toContainEqual({ type: "blackhole-escape", method: "auto-fuel" });
		expect(next.players[0]?.inBlackHole).toBe(false);
		expect(next.players[0]?.credits).toBe(0); // 20 - 50 clamped
		expect(next.players[0]?.position).toBe(19);
		expect(BLACKHOLE_AUTO_PAY_TURNS).toBe(3);
	});

	it("tracks trapped-turn count precisely across mixed outcomes", () => {
		let state = withPosition(createGame(2), "p1", 10);
		state = {
			...state,
			players: state.players.map((p) => (p.id === "p1" ? { ...p, credits: 30 } : p)),
		};
		state = trapP1(state); // trap at 14
		state = opponentTurn(roll(state, 1, 3).state, 2, 2); // turn 1: stuck → 1
		expect(state.players[0]?.blackHoleTurns).toBe(1);
		const { state: next, result } = roll(state, 4, 4); // doubles → freed, 14 + 8 = 22
		expect(next.players[0]?.inBlackHole).toBe(false);
		expect(next.players[0]?.blackHoleTurns).toBe(0);
		expect(next.players[0]?.position).toBe(22);
		expect(result.events).toContainEqual({ type: "blackhole-escape", method: "doubles" });
	});
});

describe("purity", () => {
	it("never mutates the input state on roll", () => {
		const state = withPosition(createGame(3), "p1", 26);
		const before = snapshot(state);
		rollDiceAndMove(state, rngFromFaces([4, 4]));
		expect(state).toEqual(before);
	});

	it("never mutates the input state on endTurn", () => {
		const state = roll(createGame(2), 1, 2).state;
		const before = snapshot(state);
		endTurn(state);
		expect(state).toEqual(before);
	});

	it("keeps state JSON-serializable (M4 save parity)", () => {
		const state = roll(createGame(2), 4, 4).state;
		expect(JSON.parse(JSON.stringify(state))).toEqual(state);
	});
});

describe("wrap helper", () => {
	it("wraps indices in both directions", () => {
		expect(wrap(28)).toBe(0);
		expect(wrap(-1)).toBe(BOARD_SIZE - 1);
		expect(wrap(30)).toBe(2);
	});
});
