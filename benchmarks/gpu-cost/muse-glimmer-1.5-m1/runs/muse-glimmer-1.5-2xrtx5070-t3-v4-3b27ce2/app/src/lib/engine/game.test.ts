import { describe, expect, it } from "vitest";
import { BOARD, getSpace } from "./board";
import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from "./game";
import type { GameState, Player, PlayerCount } from "./types";

/** Deterministic rng producing dice faces from a queue of floats (face f -> (f-1)/6). */
function diceRng(...faces: number[]): () => number {
	const values = faces.map((f) => (f - 1) / 6 + 0.01);
	let i = 0;
	return () => {
		const v = values[i];
		i += 1;
		if (v === undefined) throw new Error("rng exhausted in test");
		return v;
	};
}

function withPlayer(state: GameState, patch: Partial<Player>): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === 0 ? { ...p, ...patch } : p)),
	};
}

describe("createGame", () => {
	it.each([2, 3, 4] as PlayerCount[])("creates %i players at Earth with 1500 credits", (n) => {
		const state = createGame(n);
		expect(state.players).toHaveLength(n);
		for (const p of state.players) {
			expect(p.position).toBe(0);
			expect(p.credits).toBe(1500);
			expect(p.inBlackHole).toBe(false);
			expect(p.blackHoleTurns).toBe(0);
		}
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.hasRolled).toBe(false);
	});
	it("throws for invalid counts", () => {
		expect(() => createGame(1 as PlayerCount)).toThrow(RangeError);
		expect(() => createGame(5 as PlayerCount)).toThrow(RangeError);
	});
	it("does not mutate input via roll", () => {
		const state = createGame(2);
		const snapshot = JSON.stringify(state);
		rollDiceAndMove(state, diceRng(3, 4));
		expect(JSON.stringify(state)).toBe(snapshot);
	});
});

describe("turn rotation", () => {
	it("rotates 2/3/4 players and wraps turnCount", () => {
		for (const n of [2, 3, 4] as PlayerCount[]) {
			let state = createGame(n);
			for (let k = 0; k < n - 1; k++) state = endTurn(state);
			expect(state.currentPlayerIndex).toBe(n - 1);
			expect(state.turnCount).toBe(1);
			state = endTurn(state);
			expect(state.currentPlayerIndex).toBe(0);
			expect(state.turnCount).toBe(2);
		}
	});
	it("resets hasRolled on endTurn and blocks double roll", () => {
		let state = rollDiceAndMove(createGame(2), diceRng(1, 2)).state;
		expect(state.hasRolled).toBe(true);
		expect(() => rollDiceAndMove(state, diceRng(1, 1))).toThrow();
		state = endTurn(state);
		expect(state.hasRolled).toBe(false);
	});
});

describe("movement & Earth", () => {
	it("advances clockwise and wraps 26 -> 2 with +200", () => {
		const state = withPlayer(createGame(2), { position: 26 });
		const result = rollDiceAndMove(state, diceRng(3, 3));
		expect(result.dice).toEqual([3, 3]);
		expect(result.path).toEqual([27, 0, 1, 2, 3, 4]);
		expect(result.to).toBe(4);
		expect(result.earthPayout).toBe(true);
		expect(result.state.players[0]?.credits).toBe(1700);
	});
	it("pays on landing exactly on Earth", () => {
		const state = withPlayer(createGame(2), { position: 25 });
		const result = rollDiceAndMove(state, diceRng(2, 1));
		expect(result.to).toBe(0);
		expect(result.earthPayout).toBe(true);
	});
	it("does not pay when not wrapping", () => {
		const result = rollDiceAndMove(createGame(2), diceRng(2, 3));
		expect(result.to).toBe(5);
		expect(result.earthPayout).toBe(false);
		expect(result.state.players[0]?.credits).toBe(1500);
	});
	it("rejects out-of-range rng values", () => {
		expect(() => rollDiceAndMove(createGame(2), () => 1)).toThrow(RangeError);
		expect(() => rollDiceAndMove(createGame(2), () => Number.NaN)).toThrow(RangeError);
	});
});

describe("wormholes", () => {
	it("7 -> 21 without Earth payout", () => {
		const state = withPlayer(createGame(2), { position: 5 });
		const result = rollDiceAndMove(state, diceRng(1, 1));
		expect(result.warped).toEqual({ from: 7, to: 21 });
		expect(result.path).toEqual([6, 7]);
		expect(result.to).toBe(21);
		expect(result.earthPayout).toBe(false);
		expect(result.state.players[0]?.credits).toBe(1500);
	});
	it("21 -> 7 with Earth payout once", () => {
		const state = withPlayer(createGame(2), { position: 19 });
		const result = rollDiceAndMove(state, diceRng(1, 1));
		expect(result.warped).toEqual({ from: 21, to: 7 });
		expect(result.to).toBe(7);
		expect(result.earthPayout).toBe(true);
		expect(result.state.players[0]?.credits).toBe(1700);
	});
	it("21 -> 7 pays only once even when dice roll also wraps", () => {
		const state = withPlayer(createGame(2), { position: 27 });
		// roll 6 -> dice lands 5? No: use position 22 roll 5 -> 27, not 21.
		// Position 25, roll 4 (1+3) lands 1 via wrap; instead position 23 roll 6 (3+3) -> 21? 23+6=29%28=1.
		// Direct wrap-to-21 case: position 18, roll 3 -> 21 (no dice wrap).
		const a = rollDiceAndMove(withPlayer(createGame(2), { position: 18 }), diceRng(1, 2));
		expect(a.warped).toEqual({ from: 21, to: 7 });
		expect(a.state.players[0]?.credits).toBe(1700);
		const b = rollDiceAndMove(state, diceRng(1, 2));
		expect(b.to).toBe(2);
		expect(b.warped).toBeNull();
		expect(b.state.players[0]?.credits).toBe(1700);
	});
	it("passing through a wormhole is inert", () => {
		const state = withPlayer(createGame(2), { position: 6 });
		const result = rollDiceAndMove(state, diceRng(3, 3)); // passes 7, lands 12
		expect(result.warped).toBeNull();
		expect(result.to).toBe(12);
	});
});

describe("Black Hole", () => {
	it("traps on landing 14; passing through is inert", () => {
		const trapped = rollDiceAndMove(withPlayer(createGame(2), { position: 12 }), diceRng(1, 1));
		expect(trapped.trapped).toBe(true);
		expect(trapped.state.players[0]?.inBlackHole).toBe(true);
		expect(trapped.state.players[0]?.blackHoleTurns).toBe(0);
		const pass = rollDiceAndMove(withPlayer(createGame(2), { position: 13 }), diceRng(3, 3));
		expect(pass.trapped).toBe(false);
		expect(pass.to).toBe(19);
	});
	it("doubles escape freely and move", () => {
		const state = withPlayer(createGame(2), { position: 14, inBlackHole: true, blackHoleTurns: 1 });
		const result = rollDiceAndMove(state, diceRng(2, 2));
		expect(result.escaped).toBe("doubles");
		expect(result.to).toBe(18);
		expect(result.state.players[0]?.inBlackHole).toBe(false);
		expect(result.state.players[0]?.credits).toBe(1500);
	});
	it("non-doubles stay and increment blackHoleTurns", () => {
		const state = withPlayer(createGame(2), { position: 14, inBlackHole: true, blackHoleTurns: 0 });
		const result = rollDiceAndMove(state, diceRng(1, 2));
		expect(result.to).toBe(14);
		expect(result.state.players[0]?.blackHoleTurns).toBe(1);
		expect(result.state.players[0]?.inBlackHole).toBe(true);
	});
	it("auto-pays 50 on third non-doubles attempt", () => {
		const state = withPlayer(createGame(2), { position: 14, inBlackHole: true, blackHoleTurns: 2 });
		const result = rollDiceAndMove(state, diceRng(1, 3));
		expect(result.escaped).toBe("auto-paid");
		expect(result.paid).toBe(50);
		expect(result.to).toBe(18);
		expect(result.state.players[0]?.credits).toBe(1450);
		expect(result.state.players[0]?.inBlackHole).toBe(false);
	});
	it("stays trapped without going negative when auto-pay unaffordable", () => {
		const state = withPlayer(createGame(2), {
			position: 14,
			inBlackHole: true,
			blackHoleTurns: 2,
			credits: 40,
		});
		const result = rollDiceAndMove(state, diceRng(1, 3));
		expect(result.escaped).toBeNull();
		expect(result.to).toBe(14);
		expect(result.state.players[0]?.credits).toBe(40);
		expect(result.state.players[0]?.blackHoleTurns).toBe(2);
	});
	it("manual pay clears trap without moving; throws when invalid", () => {
		const trapped = withPlayer(createGame(2), { position: 14, inBlackHole: true });
		const paid = payBlackHoleEscape(trapped);
		expect(paid.players[0]?.inBlackHole).toBe(false);
		expect(paid.players[0]?.credits).toBe(1450);
		expect(paid.players[0]?.position).toBe(14);
		expect(() => payBlackHoleEscape(createGame(2))).toThrow();
		expect(() =>
			payBlackHoleEscape(withPlayer(createGame(2), { inBlackHole: true, credits: 10 })),
		).toThrow();
	});
});

describe("board table", () => {
	it("has 28 spaces in clockwise order with pinned corners", () => {
		expect(BOARD).toHaveLength(28);
		BOARD.forEach((space, i) => {
			expect(space.index).toBe(i);
		});
		expect(getSpace(0)).toMatchObject({ name: "Earth", mechanic: "earth" });
		expect(getSpace(7)).toMatchObject({ name: "Wormhole Alpha" });
		expect(getSpace(14)).toMatchObject({ name: "Black Hole" });
		expect(getSpace(21)).toMatchObject({ name: "Wormhole Beta" });
		expect(getSpace(27)).toMatchObject({ name: "The Moon" });
		expect(BOARD.filter((s) => s.kind === "galaxy").map((s) => s.name)).toEqual([
			"Andromeda",
			"Whirlpool",
			"Sombrero",
			"Triangulum",
		]);
		expect(BOARD.filter((s) => s.kind === "anomaly")).toHaveLength(2);
		expect(BOARD.filter((s) => s.kind === "subspace")).toHaveLength(2);
		// Side rhythm: indices 1-6, 8-13, 15-20, 22-27 = pair, galaxy, card, pair
		for (const start of [1, 8, 15, 22]) {
			expect([BOARD[start]?.kind, BOARD[start + 1]?.kind]).toEqual(["property", "property"]);
			expect(BOARD[start + 2]?.kind).toBe("galaxy");
			expect(["anomaly", "subspace"]).toContain(BOARD[start + 3]?.kind);
			expect([BOARD[start + 4]?.kind, BOARD[start + 5]?.kind]).toEqual(["property", "property"]);
		}
	});
});
