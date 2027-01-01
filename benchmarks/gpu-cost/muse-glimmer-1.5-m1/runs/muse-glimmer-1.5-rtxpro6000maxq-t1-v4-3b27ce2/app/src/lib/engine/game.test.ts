import { describe, expect, it } from "vitest";
import { createGame, endTurn, rollDice, rollDiceAndMove } from "./game.js";
import type { GameState, Player } from "./types.js";

function stateWith(overrides: Partial<Player>, index = 0): GameState {
	const state = createGame(2);
	const players = state.players.map((p, i) => (i === index ? { ...p, ...overrides } : { ...p }));
	return { ...state, players, currentPlayerIndex: index };
}

function current(state: GameState): Player {
	const p = state.players[state.currentPlayerIndex];
	if (!p) throw new Error("no current player");
	return p;
}

describe("createGame", () => {
	it.each([2, 3, 4])("creates %i players at Earth with 1500 credits", (count) => {
		const state = createGame(count);
		expect(state.players).toHaveLength(count);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.round).toBe(1);
		for (const p of state.players) {
			expect(p.position).toBe(0);
			expect(p.credits).toBe(1500);
			expect(p.inBlackHole).toBe(false);
			expect(p.blackHoleTurns).toBe(0);
		}
	});

	it("assigns distinct names, hulls and colors", () => {
		const state = createGame(4);
		expect(state.players.map((p) => p.name)).toEqual([
			"Player 1",
			"Player 2",
			"Player 3",
			"Player 4",
		]);
		expect(new Set(state.players.map((p) => p.hull)).size).toBe(4);
		expect(new Set(state.players.map((p) => p.color)).size).toBe(4);
	});

	it.each([0, 1, 5, -1])("throws RangeError for playerCount %i", (count) => {
		expect(() => createGame(count)).toThrow(RangeError);
	});
});

describe("endTurn", () => {
	it("rotates through 2, 3 and 4 players and increments round on wrap", () => {
		for (const count of [2, 3, 4]) {
			let state = createGame(count);
			for (let i = 0; i < count; i++) state = endTurn(state);
			expect(state.currentPlayerIndex).toBe(0);
			expect(state.round).toBe(2);
			state = endTurn(state);
			expect(state.currentPlayerIndex).toBe(1);
			expect(state.round).toBe(2);
		}
	});

	it("does not mutate the input state", () => {
		const state = createGame(2);
		const next = endTurn(state);
		expect(state.currentPlayerIndex).toBe(0);
		expect(next.currentPlayerIndex).toBe(1);
	});
});

describe("movement", () => {
	it("advances by the dice sum and reports the full path", () => {
		const result = rollDiceAndMove(createGame(2), { dice: [3, 4] });
		expect(result.dice).toEqual([3, 4]);
		expect(result.path).toEqual([1, 2, 3, 4, 5, 6, 7]);
		expect(result.state.players[0]?.position).toBe(21); // warped from 7
		expect(result.earthBonus).toBe(0);
	});

	it("wraps from 26 with a roll of 4 and awards the Earth grant", () => {
		const result = rollDiceAndMove(stateWith({ position: 26 }), { dice: [2, 2] });
		expect(result.path).toEqual([27, 0, 1, 2]);
		expect(result.state.players[0]?.position).toBe(2);
		expect(result.state.players[0]?.credits).toBe(1700);
		expect(result.earthBonus).toBe(200);
	});

	it("awards the grant when landing exactly on Earth", () => {
		const result = rollDiceAndMove(stateWith({ position: 25 }), { dice: [1, 2] });
		expect(result.state.players[0]?.position).toBe(0);
		expect(result.earthBonus).toBe(200);
		expect(result.state.players[0]?.credits).toBe(1700);
	});

	it("does not award the grant for a short move", () => {
		const result = rollDiceAndMove(createGame(2), { dice: [1, 2] });
		expect(result.earthBonus).toBe(0);
		expect(result.state.players[0]?.credits).toBe(1500);
	});

	it("is pure: input state and nested players are unmutated", () => {
		const state = createGame(2);
		const snapshot = JSON.parse(JSON.stringify(state)) as GameState;
		const result = rollDiceAndMove(state, { dice: [3, 4] });
		expect(state).toEqual(snapshot);
		expect(result.state).not.toBe(state);
		expect(result.state.players[0]).not.toBe(state.players[0]);
	});

	it("uses the injected rng when no dice are given", () => {
		const values = [0, 0.99];
		const result = rollDiceAndMove(createGame(2), { rng: () => values.shift() ?? 0 });
		expect(result.dice).toEqual([1, 6]);
	});

	it("dice take precedence over rng", () => {
		const result = rollDiceAndMove(createGame(2), { dice: [2, 3], rng: () => 0.99 });
		expect(result.dice).toEqual([2, 3]);
	});

	it("rollDice maps rng boundaries to faces 1 and 6", () => {
		expect(rollDice(() => 0)).toEqual([1, 1]);
		expect(rollDice(() => 0.999)).toEqual([6, 6]);
	});

	it.each([
		[[0, 3] as [number, number]],
		[[7, 1] as [number, number]],
		[[1.5, 2] as [number, number]],
		[[3] as unknown as [number, number]],
	])("throws RangeError for invalid dice %j", (dice) => {
		expect(() => rollDiceAndMove(createGame(2), { dice })).toThrow(RangeError);
	});

	it("throws RangeError when rng returns out-of-range values", () => {
		expect(() => rollDiceAndMove(createGame(2), { rng: () => 1 })).toThrow(RangeError);
		expect(() => rollDiceAndMove(createGame(2), { rng: () => -0.1 })).toThrow(RangeError);
	});
});

describe("wormholes", () => {
	it("warps Alpha 7 -> 21 with no Earth grant", () => {
		const result = rollDiceAndMove(createGame(2), { dice: [3, 4] });
		expect(result.warped).toEqual({ from: 7, to: 21 });
		expect(result.path.at(-1)).toBe(7);
		expect(result.state.players[0]?.position).toBe(21);
		expect(result.earthBonus).toBe(0);
	});

	it("warps Beta 21 -> 7 and awards the Earth grant exactly once", () => {
		const result = rollDiceAndMove(stateWith({ position: 18 }), { dice: [1, 2] });
		expect(result.warped).toEqual({ from: 21, to: 7 });
		expect(result.state.players[0]?.position).toBe(7);
		expect(result.earthBonus).toBe(200);
		expect(result.state.players[0]?.credits).toBe(1700);
	});

	it("never pays twice when the dice and the warp both cross Earth", () => {
		// 26 + 9 = 35 -> lands 7 (dice crossed), warps to 21 (no extra grant).
		const result = rollDiceAndMove(stateWith({ position: 26 }), { dice: [4, 5] });
		expect(result.warped).toEqual({ from: 7, to: 21 });
		expect(result.state.players[0]?.position).toBe(21);
		expect(result.earthBonus).toBe(200);
		expect(result.state.players[0]?.credits).toBe(1700);
	});

	it("does not chain warps on arrival", () => {
		const result = rollDiceAndMove(stateWith({ position: 19 }), { dice: [1, 1] });
		expect(result.warped).toEqual({ from: 21, to: 7 });
		expect(result.state.players[0]?.position).toBe(7);
	});
});

describe("Black Hole", () => {
	it("traps on landing at 14", () => {
		const result = rollDiceAndMove(stateWith({ position: 11 }), { dice: [1, 2] });
		expect(result.state.players[0]?.position).toBe(14);
		expect(result.state.players[0]?.inBlackHole).toBe(true);
		expect(result.state.players[0]?.blackHoleTurns).toBe(0);
		expect(result.trapped).toBe(true);
		expect(result.escaped).toBe(false);
	});

	it("does not trap on a warp arrival or a pass-through", () => {
		const pass = rollDiceAndMove(stateWith({ position: 13 }), { dice: [1, 2] });
		expect(pass.state.players[0]?.inBlackHole).toBe(false);
		expect(pass.state.players[0]?.position).toBe(16);
	});

	it("non-doubles while trapped stays put and counts a failed turn", () => {
		const trapped = stateWith({ position: 14, inBlackHole: true, blackHoleTurns: 0 });
		const result = rollDiceAndMove(trapped, { dice: [1, 2] });
		expect(result.path).toEqual([]);
		expect(result.state.players[0]?.position).toBe(14);
		expect(result.state.players[0]?.inBlackHole).toBe(true);
		expect(result.state.players[0]?.blackHoleTurns).toBe(1);
		expect(result.trapped).toBe(true);
		expect(result.escaped).toBe(false);
	});

	it("doubles escape for free and move by the roll", () => {
		const trapped = stateWith({ position: 14, inBlackHole: true, blackHoleTurns: 1 });
		const result = rollDiceAndMove(trapped, { dice: [3, 3] });
		expect(result.escaped).toBe(true);
		expect(result.state.players[0]?.position).toBe(20);
		expect(result.state.players[0]?.inBlackHole).toBe(false);
		expect(result.state.players[0]?.blackHoleTurns).toBe(0);
		expect(result.state.players[0]?.credits).toBe(1500);
		expect(result.path).toEqual([15, 16, 17, 18, 19, 20]);
	});

	it("payEscape burns 50 CR and moves by the roll", () => {
		const trapped = stateWith({ position: 14, inBlackHole: true, blackHoleTurns: 0 });
		const result = rollDiceAndMove(trapped, { dice: [1, 2], payEscape: true });
		expect(result.escaped).toBe(true);
		expect(result.state.players[0]?.position).toBe(17);
		expect(result.state.players[0]?.credits).toBe(1450);
	});

	it("payEscape is ignored when not trapped", () => {
		const result = rollDiceAndMove(createGame(2), { dice: [1, 2], payEscape: true });
		expect(result.state.players[0]?.credits).toBe(1500);
		expect(result.state.players[0]?.position).toBe(3);
	});

	it("unaffordable payEscape does not deduct and counts as a failed roll", () => {
		const trapped = stateWith({
			position: 14,
			inBlackHole: true,
			blackHoleTurns: 0,
			credits: 49,
		});
		const result = rollDiceAndMove(trapped, { dice: [1, 2], payEscape: true });
		expect(result.state.players[0]?.credits).toBe(49);
		expect(result.state.players[0]?.inBlackHole).toBe(true);
		expect(result.state.players[0]?.blackHoleTurns).toBe(1);
	});

	it("auto-pays on the third failed roll when affordable", () => {
		let trapped = stateWith({ position: 14, inBlackHole: true, blackHoleTurns: 0 });
		trapped = rollDiceAndMove(trapped, { dice: [1, 2] }).state;
		trapped = rollDiceAndMove(trapped, { dice: [1, 3] }).state;
		expect(current(trapped).blackHoleTurns).toBe(2);
		const result = rollDiceAndMove(trapped, { dice: [2, 3] });
		expect(result.escaped).toBe(true);
		expect(result.state.players[0]?.position).toBe(19);
		expect(result.state.players[0]?.credits).toBe(1450);
	});

	it("stays trapped on the third failed roll when unaffordable, retrying later", () => {
		const trapped = stateWith({
			position: 14,
			inBlackHole: true,
			blackHoleTurns: 2,
			credits: 10,
		});
		const result = rollDiceAndMove(trapped, { dice: [1, 2] });
		expect(result.state.players[0]?.inBlackHole).toBe(true);
		expect(result.state.players[0]?.blackHoleTurns).toBe(3);
		expect(result.state.players[0]?.credits).toBe(10);
	});

	it("escape movement re-applies warp and Earth rules", () => {
		// 14 + 7 = 21 -> warp to 7 with Earth grant, minus the 50 CR fuel.
		const trapped = stateWith({ position: 14, inBlackHole: true, blackHoleTurns: 0 });
		const result = rollDiceAndMove(trapped, { dice: [3, 4], payEscape: true });
		expect(result.warped).toEqual({ from: 21, to: 7 });
		expect(result.state.players[0]?.position).toBe(7);
		expect(result.state.players[0]?.credits).toBe(1500 - 50 + 200);
	});
});
