import { describe, expect, it } from "vitest";
import { BOARD, BOARD_SIZE } from "./board.js";
import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from "./game.js";
import type { GameState } from "./types.js";

/** rng returning floats that map to the given die faces, in order. */
function diceRng(...faces: number[]): () => number {
	let i = 0;
	return () => {
		const face = faces[i % faces.length];
		i++;
		return ((face ?? 1) - 0.5) / 6;
	};
}

function withPlayer(state: GameState, patch: Partial<GameState["players"][number]>): GameState {
	const players = state.players.slice();
	const current = players[state.currentPlayerIndex];
	if (!current) throw new Error("no current player");
	players[state.currentPlayerIndex] = { ...current, ...patch };
	return { ...state, players };
}

describe("createGame", () => {
	it.each([2, 3, 4] as const)("initializes %i players at Earth with 1500 CR", (count) => {
		const state = createGame(count);
		expect(state.players).toHaveLength(count);
		expect(state.players.every((p) => p.position === 0 && p.credits === 1500)).toBe(true);
		expect(state.players.every((p) => !p.inBlackHole && p.blackHoleTurns === 0)).toBe(true);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.round).toBe(1);
		expect(state.hasRolled).toBe(false);
	});

	it("uses a deterministic roster", () => {
		expect(createGame(4).players.map((p) => p.name)).toEqual([
			"VANGUARD-1",
			"CASSINI-2",
			"HELIOS-3",
			"AEGIS-4",
		]);
	});

	it("rejects invalid player counts", () => {
		expect(() => createGame(1 as never)).toThrow(RangeError);
		expect(() => createGame(5 as never)).toThrow(RangeError);
	});
});

describe("board data", () => {
	it("has 28 spaces with corners at 0/7/14/21 and The Moon at 27", () => {
		expect(BOARD).toHaveLength(BOARD_SIZE);
		expect(BOARD.map((s) => s.index)).toEqual(Array.from({ length: 28 }, (_, i) => i));
		expect(BOARD[0]).toMatchObject({ kind: "corner", corner: "earth", name: "Earth" });
		expect(BOARD[7]).toMatchObject({ kind: "corner", corner: "wormhole-alpha" });
		expect(BOARD[14]).toMatchObject({ kind: "corner", corner: "black-hole" });
		expect(BOARD[21]).toMatchObject({ kind: "corner", corner: "wormhole-beta" });
		expect(BOARD[27]).toMatchObject({ kind: "property", name: "The Moon" });
	});
	it("has 16 properties, 4 galaxies and 4 card spaces", () => {
		expect(BOARD.filter((s) => s.kind === "property")).toHaveLength(16);
		expect(BOARD.filter((s) => s.kind === "galaxy")).toHaveLength(4);
		expect(BOARD.filter((s) => s.kind === "card")).toHaveLength(4);
	});
});

describe("movement", () => {
	it("advances by the dice total and records the path", () => {
		const next = rollDiceAndMove(createGame(2), diceRng(3, 4));
		const player = next.players[0];
		expect(player?.position).toBe(21); // lands on wormhole, warps to 21
		expect(next.lastRoll).toEqual({ dice: [3, 4], total: 7 });
		expect(next.lastMove?.path).toEqual([1, 2, 3, 4, 5, 6, 7]);
		expect(next.lastMove?.warpedFrom).toBe(7);
	});

	it("wraps from 26 to 2 paying Earth once (pass-through)", () => {
		const state = withPlayer(createGame(2), { position: 26 });
		const next = rollDiceAndMove(state, diceRng(2, 2));
		expect(next.players[0]?.position).toBe(2);
		expect(next.players[0]?.credits).toBe(1700);
		expect(next.lastMove?.earthGrants).toBe(1);
	});

	it("pays Earth when landing exactly on 0", () => {
		const state = withPlayer(createGame(2), { position: 25 });
		const next = rollDiceAndMove(state, diceRng(1, 2));
		expect(next.players[0]?.position).toBe(0);
		expect(next.players[0]?.credits).toBe(1700);
	});

	it("does not warp when passing through 7", () => {
		const state = withPlayer(createGame(2), { position: 6 });
		const next = rollDiceAndMove(state, diceRng(1, 1));
		expect(next.players[0]?.position).toBe(8);
		expect(next.lastMove?.warpedFrom).toBeUndefined();
	});

	it("does not trap when passing through 14", () => {
		const state = withPlayer(createGame(2), { position: 13 });
		const next = rollDiceAndMove(state, diceRng(1, 1));
		expect(next.players[0]?.position).toBe(15);
		expect(next.players[0]?.inBlackHole).toBe(false);
	});

	it("warps 21 -> 7 passing Earth and paying once", () => {
		const state = withPlayer(createGame(2), { position: 19 });
		const next = rollDiceAndMove(state, diceRng(1, 1));
		expect(next.players[0]?.position).toBe(7);
		expect(next.players[0]?.credits).toBe(1700);
		expect(next.lastMove?.warpedFrom).toBe(21);
		expect(next.lastMove?.earthGrants).toBe(1);
	});

	it("warps 7 -> 21 without an Earth grant", () => {
		const state = withPlayer(createGame(2), { position: 5 });
		const next = rollDiceAndMove(state, diceRng(1, 1));
		expect(next.players[0]?.position).toBe(21);
		expect(next.players[0]?.credits).toBe(1500);
	});

	it("grants no extra turn for normal doubles", () => {
		const next = rollDiceAndMove(createGame(2), diceRng(3, 3));
		expect(next.currentPlayerIndex).toBe(0);
	});

	it("is a no-op on a second roll before endTurn", () => {
		const rolled = rollDiceAndMove(createGame(2), diceRng(1, 2));
		expect(rollDiceAndMove(rolled, diceRng(6, 6))).toBe(rolled);
	});

	it("rejects rng values outside [0, 1)", () => {
		expect(() => rollDiceAndMove(createGame(2), () => 1)).toThrow(RangeError);
		expect(() => rollDiceAndMove(createGame(2), () => -0.1)).toThrow(RangeError);
		expect(() => rollDiceAndMove(createGame(2), () => Number.NaN)).toThrow(RangeError);
	});

	it("does not mutate the input state", () => {
		const state = createGame(2);
		rollDiceAndMove(state, diceRng(2, 3));
		expect(state.players[0]?.position).toBe(0);
		expect(state.hasRolled).toBe(false);
	});
});

describe("Black Hole", () => {
	it("traps on landing on 14", () => {
		const state = withPlayer(createGame(2), { position: 12 });
		const next = rollDiceAndMove(state, diceRng(1, 1));
		expect(next.players[0]).toMatchObject({ position: 14, inBlackHole: true, blackHoleTurns: 0 });
	});

	it("escapes on doubles and moves the full roll", () => {
		const trapped = withPlayer(createGame(2), { position: 14, inBlackHole: true });
		const next = rollDiceAndMove(trapped, diceRng(2, 2));
		expect(next.players[0]).toMatchObject({ position: 18, inBlackHole: false, blackHoleTurns: 0 });
	});

	it("increments failed attempts and auto-pays on the third", () => {
		const first = withPlayer(createGame(2), { position: 14, inBlackHole: true });
		const after1 = rollDiceAndMove(first, diceRng(1, 2));
		expect(after1.players[0]).toMatchObject({ blackHoleTurns: 1, inBlackHole: true });
		const second = withPlayer(createGame(2), {
			position: 14,
			inBlackHole: true,
			blackHoleTurns: 1,
		});
		const after2 = rollDiceAndMove(second, diceRng(1, 3));
		expect(after2.players[0]).toMatchObject({ blackHoleTurns: 2, inBlackHole: true });
		const third = withPlayer(createGame(2), { position: 14, inBlackHole: true, blackHoleTurns: 2 });
		const after3 = rollDiceAndMove(third, diceRng(2, 3));
		expect(after3.players[0]).toMatchObject({
			inBlackHole: false,
			credits: 1450,
			position: 14,
		});
	});

	it("stays trapped when the third auto-pay is unaffordable and retries", () => {
		let state = withPlayer(createGame(2), {
			position: 14,
			inBlackHole: true,
			credits: 40,
			blackHoleTurns: 2,
		});
		state = rollDiceAndMove(state, diceRng(1, 2));
		expect(state.players[0]).toMatchObject({ inBlackHole: true, blackHoleTurns: 3, credits: 40 });
		const rich = withPlayer(createGame(2), {
			position: 14,
			inBlackHole: true,
			credits: 100,
			blackHoleTurns: 3,
		});
		const freed = rollDiceAndMove(rich, diceRng(1, 3));
		expect(freed.players[0]).toMatchObject({ inBlackHole: false, credits: 50 });
	});

	it("manual pay frees without moving and leaves hasRolled false", () => {
		const trapped = withPlayer(createGame(2), { position: 14, inBlackHole: true });
		const paid = payBlackHoleEscape(trapped);
		expect(paid.players[0]).toMatchObject({ credits: 1450, inBlackHole: false, position: 14 });
		expect(paid.hasRolled).toBe(false);
		const rolled = rollDiceAndMove(paid, diceRng(1, 2));
		expect(rolled.players[0]?.position).toBe(17);
	});

	it("manual pay is a no-op when not trapped or unaffordable", () => {
		const fresh = createGame(2);
		expect(payBlackHoleEscape(fresh)).toBe(fresh);
		const poor = withPlayer(createGame(2), { position: 14, inBlackHole: true, credits: 49 });
		expect(payBlackHoleEscape(poor)).toBe(poor);
	});
});

describe("endTurn", () => {
	it("rotates players and increments the round on wrap", () => {
		let state = createGame(3);
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(1);
		state = endTurn(state);
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.round).toBe(2);
	});

	it("clears hasRolled but retains lastRoll", () => {
		const rolled = rollDiceAndMove(createGame(2), diceRng(1, 2));
		const next = endTurn(rolled);
		expect(next.hasRolled).toBe(false);
		expect(next.lastRoll).toEqual({ dice: [1, 2], total: 3 });
	});
});
