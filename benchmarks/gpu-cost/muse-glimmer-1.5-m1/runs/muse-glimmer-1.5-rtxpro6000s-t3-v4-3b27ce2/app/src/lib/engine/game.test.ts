import { describe, expect, it } from "vitest";
import { BOARD } from "./board";
import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from "./game";
import type { GameState, Player } from "./types";

function at(state: GameState, position: number, patch: Partial<Player> = {}): GameState {
	const players = state.players.map((p, i) =>
		i === state.currentPlayerIndex ? { ...p, position, ...patch } : p,
	);
	return { ...state, players };
}

function current(state: GameState): Player {
	const p = state.players[state.currentPlayerIndex];
	if (!p) throw new Error("no current player");
	return p;
}

describe("BOARD", () => {
	it("has 28 spaces with matching indices and corner invariants", () => {
		expect(BOARD).toHaveLength(28);
		BOARD.forEach((s, i) => {
			expect(s.index).toBe(i);
		});
		expect(BOARD[0]).toMatchObject({ name: "Earth", kind: "corner", corner: "earth" });
		expect(BOARD[7]).toMatchObject({ name: "Wormhole Alpha", corner: "wormhole-alpha" });
		expect(BOARD[14]).toMatchObject({ name: "Black Hole", corner: "black-hole" });
		expect(BOARD[21]).toMatchObject({ name: "Wormhole Beta", corner: "wormhole-beta" });
		expect(BOARD[27]).toMatchObject({ name: "The Moon", kind: "property" });
	});

	it("has 16 properties, 2 per group, with strictly increasing tiers and baseRent === tiers[0]", () => {
		const props = BOARD.filter((s) => s.kind === "property");
		expect(props).toHaveLength(16);
		const byGroup = new Map<string, number>();
		for (const p of props) {
			byGroup.set(p.groupId, (byGroup.get(p.groupId) ?? 0) + 1);
			expect(p.baseRent).toBe(p.rentTiers[0]);
			for (let i = 1; i < 5; i++) expect(p.rentTiers[i]).toBeGreaterThan(p.rentTiers[i - 1] ?? 0);
			expect(p.price).toBeGreaterThan(0);
		}
		expect([...byGroup.values()]).toEqual([2, 2, 2, 2, 2, 2, 2, 2]);
	});

	it("places galaxies and card decks in side rhythm", () => {
		expect(BOARD[3]).toMatchObject({ name: "Andromeda", kind: "galaxy" });
		expect(BOARD[10]).toMatchObject({ name: "Whirlpool", kind: "galaxy" });
		expect(BOARD[17]).toMatchObject({ name: "Sombrero", kind: "galaxy" });
		expect(BOARD[24]).toMatchObject({ name: "Triangulum", kind: "galaxy" });
		expect(BOARD[4]).toMatchObject({ kind: "card", deck: "anomaly" });
		expect(BOARD[11]).toMatchObject({ kind: "card", deck: "subspace" });
		expect(BOARD[18]).toMatchObject({ kind: "card", deck: "anomaly" });
		expect(BOARD[25]).toMatchObject({ kind: "card", deck: "subspace" });
	});
});

describe("createGame", () => {
	it.each([2, 3, 4])("initialises %i players at Earth with 1500 CR", (count) => {
		const s = createGame(count);
		expect(s.players).toHaveLength(count);
		s.players.forEach((p, i) => {
			expect(p.id).toBe(i);
			expect(p.position).toBe(0);
			expect(p.credits).toBe(1500);
			expect(p.inBlackHole).toBe(false);
			expect(p.blackHoleTurns).toBe(0);
		});
		expect(new Set(s.players.map((p) => p.hull)).size).toBe(count);
		expect(s.currentPlayerIndex).toBe(0);
		expect(s.lastRoll).toBeNull();
	});

	it.each([0, 1, 5, -1])("rejects player count %i", (count) => {
		expect(() => createGame(count)).toThrow(RangeError);
	});
});

describe("endTurn", () => {
	it.each([2, 3, 4])("rotates through %i players and wraps", (count) => {
		let s = createGame(count);
		for (let i = 1; i <= count; i++) {
			s = endTurn(s);
			expect(s.currentPlayerIndex).toBe(i % count);
		}
	});
});

describe("rollDiceAndMove", () => {
	it("moves clockwise and records lastMove path", () => {
		const s = rollDiceAndMove(createGame(2), [2, 3]);
		expect(current(s).position).toBe(5);
		expect(s.lastRoll).toEqual([2, 3]);
		expect(s.lastMove).toMatchObject({ from: 0, to: 5, path: [1, 2, 3, 4, 5] });
	});

	it("wraps 26 -> 2 with Earth payout", () => {
		const s = rollDiceAndMove(at(createGame(2), 26), [2, 2]);
		expect(current(s).position).toBe(2);
		expect(current(s).credits).toBe(1700);
		expect(s.lastMove).toMatchObject({ passedEarth: true, path: [27, 0, 1, 2] });
	});

	it("pays on landing exactly on Earth", () => {
		const s = rollDiceAndMove(at(createGame(2), 25), [1, 2]);
		expect(current(s).position).toBe(0);
		expect(current(s).credits).toBe(1700);
	});

	it("does not pay when not crossing Earth", () => {
		const s = rollDiceAndMove(at(createGame(2), 3), [1, 1]);
		expect(current(s).position).toBe(5);
		expect(current(s).credits).toBe(1500);
	});

	it("warps Alpha 7 -> 21 with no payout", () => {
		const s = rollDiceAndMove(at(createGame(2), 4), [1, 2]);
		expect(current(s).position).toBe(21);
		expect(current(s).credits).toBe(1500);
		expect(s.lastMove).toMatchObject({ warpedTo: 21, to: 21, path: [5, 6, 7] });
	});

	it("warps Beta 21 -> 7 with Earth payout, no chain", () => {
		const s = rollDiceAndMove(at(createGame(2), 18), [1, 2]);
		expect(current(s).position).toBe(7);
		expect(current(s).credits).toBe(1700);
		expect(s.lastMove).toMatchObject({ warpedTo: 7, passedEarth: true });
	});

	it("pays only once when normal move and warp both cross Earth (26 -> 7 -> 21)", () => {
		const s = rollDiceAndMove(at(createGame(2), 26), [4, 5]);
		expect(current(s).position).toBe(21);
		expect(current(s).credits).toBe(1700);
	});

	it("traps on landing on the Black Hole", () => {
		const s = rollDiceAndMove(at(createGame(2), 11), [1, 2]);
		expect(current(s).position).toBe(14);
		expect(current(s).inBlackHole).toBe(true);
		expect(current(s).blackHoleTurns).toBe(0);
		expect(s.lastMove).toMatchObject({ trapped: true });
	});

	it("trapped non-doubles stays and increments turns", () => {
		const trapped = at(createGame(2), 14, { inBlackHole: true, blackHoleTurns: 0 });
		const s = rollDiceAndMove(trapped, [1, 2]);
		expect(current(s).position).toBe(14);
		expect(current(s).inBlackHole).toBe(true);
		expect(current(s).blackHoleTurns).toBe(1);
		expect(s.lastMove).toMatchObject({ from: 14, to: 14, path: [14], trapped: true });
	});

	it("trapped doubles escapes and moves fully", () => {
		const trapped = at(createGame(2), 14, { inBlackHole: true, blackHoleTurns: 1 });
		const s = rollDiceAndMove(trapped, [2, 2]);
		expect(current(s).position).toBe(18);
		expect(current(s).inBlackHole).toBe(false);
		expect(s.lastMove).toMatchObject({ escaped: true, to: 18 });
	});

	it("trapped third turn auto-pays 50 and escapes", () => {
		const trapped = at(createGame(2), 14, { inBlackHole: true, blackHoleTurns: 2 });
		const s = rollDiceAndMove(trapped, [1, 2]);
		expect(current(s).position).toBe(17);
		expect(current(s).credits).toBe(1450);
		expect(current(s).inBlackHole).toBe(false);
	});

	it("auto-pay clamps credits at zero and still escapes", () => {
		const trapped = at(createGame(2), 14, { inBlackHole: true, blackHoleTurns: 2, credits: 30 });
		const s = rollDiceAndMove(trapped, [1, 2]);
		expect(current(s).credits).toBe(0);
		expect(current(s).position).toBe(17);
	});

	it("rejects invalid dice", () => {
		const s = createGame(2);
		expect(() => rollDiceAndMove(s, [0, 3])).toThrow(RangeError);
		expect(() => rollDiceAndMove(s, [7, 1])).toThrow(RangeError);
		expect(() => rollDiceAndMove(s, [1.5, 2])).toThrow(RangeError);
		expect(() => rollDiceAndMove(s, [1] as unknown as readonly [number, number])).toThrow(
			RangeError,
		);
		expect(() => rollDiceAndMove(s, "3,4" as unknown as readonly [number, number])).toThrow(
			RangeError,
		);
		expect(() => rollDiceAndMove(s)).toThrow();
	});

	it("uses injected rng when dice omitted", () => {
		const s = rollDiceAndMove(createGame(2), undefined, () => 0.5);
		expect(s.lastRoll).toEqual([4, 4]);
		expect(current(s).position).toBe(8);
	});

	it("never mutates the input state", () => {
		const before = createGame(2);
		const snapshot = JSON.parse(JSON.stringify(before)) as GameState;
		const after = rollDiceAndMove(before, [3, 3]);
		expect(before).toEqual(snapshot);
		expect(after).not.toBe(before);
		expect(after.players[0]).not.toBe(before.players[0]);
	});
});

describe("payBlackHoleEscape", () => {
	it("pays 50, clears trap and resets turns without moving", () => {
		const trapped = at(createGame(2), 14, { inBlackHole: true, blackHoleTurns: 1 });
		const s = payBlackHoleEscape(trapped);
		expect(current(s).credits).toBe(1450);
		expect(current(s).inBlackHole).toBe(false);
		expect(current(s).blackHoleTurns).toBe(0);
		expect(current(s).position).toBe(14);
	});

	it("is a no-op returning the same reference when not trapped or too poor", () => {
		const free = createGame(2);
		expect(payBlackHoleEscape(free)).toBe(free);
		const poor = at(createGame(2), 14, { inBlackHole: true, credits: 49 });
		expect(payBlackHoleEscape(poor)).toBe(poor);
	});
});
