import { describe, expect, it } from "vitest";
import { BOARD } from "./board";
import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from "./game";
import type { GameState } from "./types";

const roll = (a: number, b: number) => () => [a, b] as const;

function withPlayer(state: GameState, patch: Partial<GameState["players"][number]>): GameState {
	return {
		...state,
		players: state.players.map((p, i) => (i === 0 ? { ...p, ...patch } : { ...p })),
	};
}

describe("createGame", () => {
	it.each([2, 3, 4])("initializes %i players at Earth with 1500 CR", (n) => {
		const s = createGame(n);
		expect(s.players).toHaveLength(n);
		expect(s.currentPlayerIndex).toBe(0);
		for (const p of s.players) {
			expect(p.position).toBe(0);
			expect(p.credits).toBe(1500);
			expect(p.inBlackHole).toBe(false);
			expect(p.blackHoleTurns).toBe(0);
		}
	});
	it.each([0, 1, 5, -1, 2.5])("rejects invalid player count %s", (n) => {
		expect(() => createGame(n)).toThrow(RangeError);
	});
});

describe("turn rotation", () => {
	it.each([2, 3, 4])("rotates through %i players and wraps", (n) => {
		let s = createGame(n);
		for (let i = 0; i < n; i++) s = endTurn(s);
		expect(s.currentPlayerIndex).toBe(0);
		const mid = endTurn(createGame(n));
		expect(mid.currentPlayerIndex).toBe(1);
		expect(mid.players[0]?.position).toBe(0);
	});
	it("does not mutate the input state", () => {
		const s = createGame(2);
		const next = endTurn(s);
		expect(next).not.toBe(s);
		expect(next.currentPlayerIndex).toBe(1);
		expect(s.currentPlayerIndex).toBe(0);
	});
});

describe("movement", () => {
	it("advances by the dice total and records every step", () => {
		const { state, result } = rollDiceAndMove(createGame(2), roll(3, 4));
		expect(result).toMatchObject({ dice: [3, 4], total: 7, steps: [1, 2, 3, 4, 5, 6, 7] });
		expect(state.players[0]?.position).toBe(21); // 7 warps to 21
	});
	it("wraps 26 -> 2 and pays the Earth grant once", () => {
		const s = withPlayer(createGame(2), { position: 26 });
		const { state, result } = rollDiceAndMove(s, roll(1, 3));
		expect(result.steps).toEqual([27, 0, 1, 2]);
		expect(result.passedEarth).toBe(true);
		expect(state.players[0]?.position).toBe(2);
		expect(state.players[0]?.credits).toBe(1700);
	});
	it("pays the Earth grant when landing exactly on Earth", () => {
		const s = withPlayer(createGame(2), { position: 26 });
		const { state, result } = rollDiceAndMove(s, roll(1, 1));
		expect(state.players[0]?.position).toBe(0);
		expect(result.passedEarth).toBe(true);
		expect(state.players[0]?.credits).toBe(1700);
	});
	it("does not pay when not passing Earth", () => {
		const { state, result } = rollDiceAndMove(createGame(2), roll(2, 3));
		expect(result.passedEarth).toBe(false);
		expect(state.players[0]?.credits).toBe(1500);
		expect(state.players[0]?.position).toBe(5);
	});
	it("does not mutate the input state", () => {
		const s = createGame(2);
		const { state } = rollDiceAndMove(s, roll(2, 3));
		expect(state).not.toBe(s);
		expect(s.players[0]?.position).toBe(0);
	});
	it("rejects out-of-range injected dice", () => {
		expect(() => rollDiceAndMove(createGame(2), roll(0, 3))).toThrow(RangeError);
		expect(() => rollDiceAndMove(createGame(2), roll(3, 7))).toThrow(RangeError);
	});
});

describe("wormholes", () => {
	it("Alpha (7) warps to 21 with no payout", () => {
		const { state, result } = rollDiceAndMove(createGame(2), roll(3, 4));
		expect(result.wormhole).toBe("alpha");
		expect(result.passedEarth).toBe(false);
		expect(state.players[0]?.credits).toBe(1500);
		expect(state.players[0]?.position).toBe(21);
	});
	it("Beta (21) warps to 7 and pays Earth once", () => {
		const s = withPlayer(createGame(2), { position: 19 });
		const { state, result } = rollDiceAndMove(s, roll(1, 1));
		expect(result.steps).toEqual([20, 21]);
		expect(result.wormhole).toBe("beta");
		expect(result.passedEarth).toBe(true);
		expect(state.players[0]?.position).toBe(7);
		expect(state.players[0]?.credits).toBe(1700);
	});
	it("passing through a wormhole does nothing", () => {
		const s = withPlayer(createGame(2), { position: 5 });
		const { state, result } = rollDiceAndMove(s, roll(2, 3));
		expect(result.wormhole).toBeNull();
		expect(state.players[0]?.position).toBe(10);
	});
	it("dice Earth pass plus Alpha warp pays exactly once", () => {
		const s = withPlayer(createGame(2), { position: 26 });
		const { state, result } = rollDiceAndMove(s, roll(4, 5)); // 26->...->7 wraps through 0
		expect(result.wormhole).toBe("alpha");
		expect(state.players[0]?.credits).toBe(1700);
		expect(state.players[0]?.position).toBe(21);
	});
});

describe("black hole", () => {
	const trappedAt = (): GameState =>
		withPlayer(createGame(2), { position: 14, inBlackHole: true, blackHoleTurns: 0 });

	it("landing on 14 traps the ship", () => {
		const s = withPlayer(createGame(2), { position: 12 });
		const { state, result } = rollDiceAndMove(s, roll(1, 1));
		expect(state.players[0]?.position).toBe(14);
		expect(state.players[0]?.inBlackHole).toBe(true);
		expect(state.players[0]?.blackHoleTurns).toBe(0);
		expect(result.trapped).toBe(true);
		expect(result.escaped).toBe(false);
	});
	it("non-doubles stays trapped and counts turns", () => {
		const { state, result } = rollDiceAndMove(trappedAt(), roll(1, 2));
		expect(result.steps).toEqual([]);
		expect(result.trapped).toBe(true);
		expect(state.players[0]?.position).toBe(14);
		expect(state.players[0]?.blackHoleTurns).toBe(1);
	});
	it("doubles frees the player and moves them", () => {
		const { state, result } = rollDiceAndMove(trappedAt(), roll(2, 2));
		expect(result.escaped).toBe(true);
		expect(result.trapped).toBe(false);
		expect(result.steps).toEqual([15, 16, 17, 18]);
		expect(state.players[0]?.position).toBe(18);
		expect(state.players[0]?.blackHoleTurns).toBe(0);
	});
	it("third trapped turn auto-pays 50 CR and moves", () => {
		const s = withPlayer(createGame(2), {
			position: 14,
			inBlackHole: true,
			blackHoleTurns: 2,
			credits: 1500,
		});
		const { state, result } = rollDiceAndMove(s, roll(1, 2));
		expect(result.autoPaid).toBe(true);
		expect(result.escaped).toBe(true);
		expect(state.players[0]?.credits).toBe(1450);
		expect(state.players[0]?.position).toBe(17);
	});
	it("third trapped turn with <50 CR stays trapped", () => {
		const s = withPlayer(createGame(2), {
			position: 14,
			inBlackHole: true,
			blackHoleTurns: 2,
			credits: 40,
		});
		const { state, result } = rollDiceAndMove(s, roll(1, 2));
		expect(result.autoPaid).toBe(false);
		expect(result.trapped).toBe(true);
		expect(state.players[0]?.credits).toBe(40);
		expect(state.players[0]?.blackHoleTurns).toBe(3);
	});
	it("paid escape clears the trap without moving", () => {
		const { state, ok } = payBlackHoleEscape(trappedAt());
		expect(ok).toBe(true);
		expect(state.players[0]?.credits).toBe(1450);
		expect(state.players[0]?.inBlackHole).toBe(false);
		expect(state.players[0]?.blackHoleTurns).toBe(0);
		expect(state.players[0]?.position).toBe(14);
		expect(state.currentPlayerIndex).toBe(0);
	});
	it("paid escape rejects when not trapped or unaffordable", () => {
		expect(payBlackHoleEscape(createGame(2)).ok).toBe(false);
		const broke = withPlayer(createGame(2), {
			position: 14,
			inBlackHole: true,
			blackHoleTurns: 0,
			credits: 49,
		});
		const { state, ok } = payBlackHoleEscape(broke);
		expect(ok).toBe(false);
		expect(state.players[0]?.credits).toBe(49);
		expect(state.players[0]?.inBlackHole).toBe(true);
	});
	it("doubles escape can re-trap on 14", () => {
		const s = withPlayer(createGame(2), { position: 14, inBlackHole: true, blackHoleTurns: 1 });
		const { state, result } = rollDiceAndMove(s, roll(3, 3));
		expect(result.escaped).toBe(true);
		expect(state.players[0]?.position).toBe(20);
		expect(state.players[0]?.inBlackHole).toBe(false);
	});
});

describe("board", () => {
	it("has 28 unique spaces with canonical corners", () => {
		expect(BOARD).toHaveLength(28);
		// Card decks repeat by design (2 anomaly + 2 subspace); indices are unique.
		expect(new Set(BOARD.map((s) => s.index)).size).toBe(28);
		for (const [i, s] of BOARD.entries()) expect(s.index).toBe(i);
		expect(BOARD[0]).toMatchObject({ kind: "corner", corner: "earth", name: "Earth" });
		expect(BOARD[7]).toMatchObject({ kind: "corner", corner: "wormhole-alpha" });
		expect(BOARD[14]).toMatchObject({ kind: "corner", corner: "black-hole" });
		expect(BOARD[21]).toMatchObject({ kind: "corner", corner: "wormhole-beta" });
		expect(BOARD[27]).toMatchObject({ kind: "property", name: "The Moon" });
	});
	it("has 16 properties, 4 galaxies, 4 cards", () => {
		expect(BOARD.filter((s) => s.kind === "property")).toHaveLength(16);
		expect(BOARD.filter((s) => s.kind === "galaxy")).toHaveLength(4);
		expect(BOARD.filter((s) => s.kind === "card")).toHaveLength(4);
	});
});
