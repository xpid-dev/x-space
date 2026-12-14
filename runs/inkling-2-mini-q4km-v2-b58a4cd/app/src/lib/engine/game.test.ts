import { describe, expect, it } from "vitest";
import { SPACES } from "./board";
import { createGame, endTurn, payFuelAndMove, rollDiceAndMove } from "./game";
import type { GameState, Rng } from "./types";

/** Build an RNG that returns dice values 1..6 in order (via their internal float). */
const rngForDice = (...dice: number[]): Rng => {
	let i = 0;
	return () => {
		const d = dice[i % dice.length];
		i++;
		return (d - 1) / 6 + 0.01; // maps 1+floor(rng()*6) to exactly d
	};
};

/** Clone the state and place a player at a given space (test setup helper). */
const at = (state: GameState, playerId: number, position: number): GameState => {
	const copy = structuredClone(state);
	copy.players[playerId].position = position;
	return copy;
};

/** Clone the state and set a player's credits. */
const withCredits = (state: GameState, playerId: number, credits: number): GameState => {
	const copy = structuredClone(state);
	copy.players[playerId].credits = credits;
	return copy;
};

/** Force a player to be trapped at the Black Hole (position 14). */
const trapped = (state: GameState, playerId: number, blackHoleTurns = 0): GameState => {
	const copy = structuredClone(state);
	const p = copy.players[playerId];
	p.position = 14;
	p.inBlackHole = true;
	p.blackHoleTurns = blackHoleTurns;
	return copy;
};

describe("createGame", () => {
	it("creates 2 players at Earth with starting credits", () => {
		const state = createGame(2);
		expect(state.players).toHaveLength(2);
		expect(state.players[0].position).toBe(0);
		expect(state.players[1].position).toBe(0);
		expect(state.players.every((p) => p.credits === 1500)).toBe(true);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.turnNumber).toBe(1);
		expect(state.log).toHaveLength(1);
	});

	it("creates 3 and 4 players", () => {
		expect(createGame(3).players).toHaveLength(3);
		expect(createGame(4).players).toHaveLength(4);
		expect(createGame(3).playerCount).toBe(3);
	});
});

describe("board data", () => {
	it("has 28 spaces with valid coordinates and side assignment", () => {
		expect(SPACES).toHaveLength(28);
		const seen = new Set(SPACES.map((s) => `${s.row},${s.col}`));
		expect(seen.size).toBe(28); // every space occupies a distinct perimeter cell
		expect(SPACES[0]).toMatchObject({ row: 7, col: 7, kind: "go", grant: 200 });
		expect(SPACES[7]).toMatchObject({ row: 7, col: 0, kind: "wormhole", warpTarget: 21 });
		expect(SPACES[14]).toMatchObject({ row: 0, col: 0, kind: "blackhole", fuelCost: 150 });
		expect(SPACES[21]).toMatchObject({ row: 0, col: 7, kind: "wormhole", warpTarget: 7 });
		expect(SPACES[27]).toMatchObject({ row: 6, col: 7, kind: "property", name: "The Moon" });
	});
});

describe("turn rotation & endTurn", () => {
	it("rotates through 2 players", () => {
		let state = createGame(2);
		expect(state.currentPlayerIndex).toBe(0);
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(1);
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(0);
	});

	it("rotates through 4 players in order", () => {
		let state = createGame(4);
		const order: number[] = [];
		for (let i = 0; i < 4; i++) {
			order.push(endTurn(state).currentPlayerIndex);
			state = endTurn(state);
		}
		expect(order[0]).toBe(1);
		expect(order[1]).toBe(2);
		expect(order[2]).toBe(3);
		expect(order[3]).toBe(0);
	});

	it("increments turnNumber on endTurn", () => {
		let state = createGame(2);
		state = endTurn(state);
		expect(state.turnNumber).toBe(2);
		expect(state.players[0].position).toBe(0);
	});
});

describe("movement & Earth payout", () => {
	it("advances the active player by the dice total", () => {
		const state = createGame(2);
		const result = rollDiceAndMove(state, rngForDice(3, 2)); // total 5 → 5 (not wormhole)
		expect(result.state.players[0].position).toBe(5);
	});

	it("wraps around the board and grants Earth +200", () => {
		let state = createGame(2);
		state = at(state, 0, 26);
		const result = rollDiceAndMove(state, rngForDice(2, 2)); // total 4 → 30 → 2, passes 0
		expect(result.state.players[0].position).toBe(2);
		expect(result.state.players[0].credits).toBe(1700);
		const grant = result.events.find((e) => e.type === "earth-grant");
		expect(grant).toBeTruthy();
	});

	it("grants Earth +200 when landing on Earth", () => {
		let state = createGame(2);
		state = at(state, 0, 26);
		const result = rollDiceAndMove(state, rngForDice(1, 1)); // total 2 → 28 → 0
		expect(result.state.players[0].position).toBe(0);
		expect(result.state.players[0].credits).toBe(1700);
	});

	it("grants Earth once even when passing and landing checks both hit", () => {
		let state = createGame(2);
		state = at(state, 0, 26);
		const result = rollDiceAndMove(state, rngForDice(4, 4)); // total 8 → 34 → 6, passes 0
		const grants = result.events.filter((e) => e.type === "earth-grant");
		expect(grants).toHaveLength(1);
		expect(result.state.players[0].credits).toBe(1700);
	});
});

describe("wormholes", () => {
	it("Wormhole Alpha (7) warps forward 14 spaces to Wormhole Beta (21)", () => {
		let state = createGame(2);
		state = at(state, 0, 5);
		const result = rollDiceAndMove(state, rngForDice(1, 1)); // total 2 → 7
		expect(result.state.players[0].position).toBe(21);
		const warp = result.events.find((e) => e.type === "warp");
		expect(warp).toBeTruthy();
		if (warp?.type === "warp") expect(warp.via).toBe(7);
		// No Earth pass from 7 → 21: no grant.
		expect(result.state.players[0].credits).toBe(1500);
	});

	it("Wormhole Beta (21) warps forward 14 spaces to Wormhole Alpha (7), passing Earth (+200)", () => {
		let state = createGame(2);
		state = at(state, 0, 19);
		const result = rollDiceAndMove(state, rngForDice(1, 1)); // total 2 → 21
		expect(result.state.players[0].position).toBe(7);
		const warp = result.events.find((e) => e.type === "warp");
		expect(warp).toBeTruthy();
		if (warp?.type === "warp") expect(warp.via).toBe(21);
		expect(result.state.players[0].credits).toBe(1700);
	});
});

describe("Black Hole", () => {
	it("traps a ship landing on Black Hole and does not move on later solved turns", () => {
		let state = createGame(2);
		state = at(state, 0, 12);
		const result = rollDiceAndMove(state, rngForDice(1, 1)); // total 2 → 14
		expect(result.state.players[0].position).toBe(14);
		expect(result.state.players[0].inBlackHole).toBe(true);
		expect(result.state.players[0].blackHoleTurns).toBe(1);
		expect(result.state.awaitingEscape?.playerId).toBe(0);
		expect(result.state.awaitingEscape?.moveTotal).toBe(2);
	});

	it("escapes on doubles and moves by the dice total", () => {
		let state = createGame(2);
		state = trapped(state, 0);
		const result = rollDiceAndMove(state, rngForDice(3, 3)); // doubles → move 6
		expect(result.state.players[0].inBlackHole).toBe(false);
		expect(result.state.players[0].blackHoleTurns).toBe(0);
		expect(result.state.players[0].position).toBe(20); // 14 + 6
		const escapeEvent = result.events.find((e) => e.type === "escape");
		expect(escapeEvent).toMatchObject({ type: "escape", via: "doubles" });
	});

	it("awaits fuel payment on non-doubles trapped turn 1, then escapes by paying fuel", () => {
		let state = createGame(2);
		state = trapped(state, 0);
		const result = rollDiceAndMove(state, rngForDice(4, 2)); // total 6, non-doubles
		expect(result.state.players[0].position).toBe(14); // stays
		expect(result.state.players[0].inBlackHole).toBe(true);
		expect(result.state.players[0].blackHoleTurns).toBe(1);
		expect(result.state.awaitingEscape).toMatchObject({
			playerId: 0,
			fuelCost: 150,
			canAfford: true,
			moveTotal: 6,
		});

		const paid = payFuelAndMove(result.state);
		expect(paid.state.players[0].credits).toBe(1350);
		expect(paid.state.players[0].inBlackHole).toBe(false);
		expect(paid.state.players[0].position).toBe(20);
		expect(paid.state.awaitingEscape).toBeNull();
	});

	it("auto-pays fuel on trapped turn 3 when affordable", () => {
		let state = createGame(2);
		state = trapped(state, 0, 2);
		const result = rollDiceAndMove(state, rngForDice(4, 2)); // turn 3, non-doubles
		expect(result.state.players[0].credits).toBe(1350);
		expect(result.state.players[0].inBlackHole).toBe(false);
		expect(result.state.players[0].position).toBe(20);
		expect(result.state.awaitingEscape).toBeNull();
	});

	it("stays trapped on trapped turn 3 when unaffordable", () => {
		let state = createGame(2);
		state = trapped(withCredits(state, 0, 100), 0, 2);
		const result = rollDiceAndMove(state, rngForDice(4, 2));
		expect(result.state.players[0].credits).toBe(100);
		expect(result.state.players[0].inBlackHole).toBe(true);
		expect(result.state.players[0].position).toBe(14);
		expect(result.state.players[0].blackHoleTurns).toBe(3);
		expect(result.state.awaitingEscape).toBeNull();
	});

	it("refuses fuel payment when the player cannot afford it", () => {
		let state = createGame(2);
		state = trapped(withCredits(state, 0, 50), 0);
		const result = rollDiceAndMove(state, rngForDice(4, 2));
		expect(result.state.awaitingEscape?.canAfford).toBe(false);
		const paid = payFuelAndMove(result.state);
		expect(paid.state.players[0].inBlackHole).toBe(true);
		expect(paid.state.players[0].credits).toBe(50);
		expect(paid.state.awaitingEscape).toBeNull();
	});

	it("holds position when the player ends the turn while awaiting fuel", () => {
		let state = createGame(2);
		state = trapped(at(state, 0, 14), 0);
		const result = rollDiceAndMove(state, rngForDice(4, 2));
		const ended = endTurn(result.state);
		expect(ended.awaitingEscape).toBeNull();
		expect(ended.players[0].position).toBe(14);
		expect(ended.players[0].inBlackHole).toBe(true);
		expect(ended.players[0].blackHoleTurns).toBe(1);
		expect(ended.currentPlayerIndex).toBe(1);
	});
});

describe("state purity", () => {
	it("does not mutate the input state", () => {
		const state = at(createGame(2), 0, 10);
		const snapshot = structuredClone(state);
		const result = rollDiceAndMove(state, rngForDice(3, 4));
		expect(state).toEqual(snapshot);
		expect(result.state).not.toBe(state);
		expect(result.state.players[0]).not.toBe(state.players[0]);
	});
});
