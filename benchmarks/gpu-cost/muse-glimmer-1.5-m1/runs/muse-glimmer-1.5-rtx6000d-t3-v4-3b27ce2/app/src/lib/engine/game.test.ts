import { describe, expect, it } from "vitest";
import { BOARD } from "./board";
import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from "./game";
import type { GameState } from "./types";

const at = (
	state: GameState,
	pos: number,
	patch: Partial<GameState["players"][number]> = {},
): GameState => ({
	...state,
	players: state.players.map((p, i) => (i === 0 ? { ...p, position: pos, ...patch } : p)),
});

describe("createGame", () => {
	it.each([2, 3, 4] as const)("initializes %i players at 0 with 1500 CR", (n) => {
		const s = createGame(n);
		expect(s.players).toHaveLength(n);
		expect(s.players.every((p) => p.position === 0 && p.credits === 1500 && !p.inBlackHole)).toBe(
			true,
		);
		expect(s.currentPlayerIndex).toBe(0);
		expect(new Set(s.players.map((p) => p.hull)).size).toBe(n);
	});
	it("rejects invalid counts", () => {
		expect(() => createGame(1 as never)).toThrow(RangeError);
		expect(() => createGame(5 as never)).toThrow(RangeError);
	});
	it("is pure / non-mutating", () => {
		const s = createGame(2);
		const r = rollDiceAndMove(s, [1, 2]);
		expect(s.players[0]?.position).toBe(0);
		expect(r.state.players[0]?.position).toBe(3);
	});
});

describe("movement & Earth grant", () => {
	it("moves by dice total", () => {
		const r = rollDiceAndMove(createGame(2), [3, 4]);
		expect(r.path).toEqual([1, 2, 3, 4, 5, 6, 7]);
		expect(r.state.players[0]?.position).toBe(21); // 7 warps to 21
		expect(r.events).toContainEqual({ type: "wormhole-warp", playerId: 0, from: 7, to: 21 });
	});
	it("wraps 26 -> 2 and grants +200 once", () => {
		const r = rollDiceAndMove(at(createGame(2), 26), [2, 2]);
		expect(r.path).toEqual([27, 0, 1, 2]);
		expect(r.state.players[0]?.position).toBe(2);
		expect(r.state.players[0]?.credits).toBe(1700);
		expect(r.events.filter((e) => e.type === "earth-grant")).toHaveLength(1);
	});
	it("landing on Earth grants +200", () => {
		const r = rollDiceAndMove(at(createGame(2), 25), [1, 2]);
		expect(r.state.players[0]?.position).toBe(0);
		expect(r.state.players[0]?.credits).toBe(1700);
	});
	it("double-roll is a no-op (even with invalid dice)", () => {
		const once = rollDiceAndMove(createGame(2), [1, 2]).state;
		const again = rollDiceAndMove(once, [9, 9]);
		expect(again.state).toBe(once);
		expect(again.path).toEqual([]);
	});
	it("rejects invalid dice", () => {
		expect(() => rollDiceAndMove(createGame(2), [0, 3])).toThrow(RangeError);
		expect(() => rollDiceAndMove(createGame(2), [2, 7])).toThrow(RangeError);
		expect(() => rollDiceAndMove(createGame(2), [1.5, 2])).toThrow(RangeError);
	});
	it("rng seam produces dice when omitted", () => {
		const r = rollDiceAndMove(createGame(2), undefined, () => 0);
		expect(r.dice).toEqual([1, 1]);
	});
});

describe("wormholes", () => {
	it("7 -> 21 with no Earth grant", () => {
		const r = rollDiceAndMove(at(createGame(2), 5), [1, 1]);
		expect(r.state.players[0]?.position).toBe(21);
		expect(r.state.players[0]?.credits).toBe(1500);
		expect(r.events).toEqual([{ type: "wormhole-warp", playerId: 0, from: 7, to: 21 }]);
	});
	it("21 -> 7 with +200 grant, no chaining", () => {
		const r = rollDiceAndMove(at(createGame(2), 19), [1, 1]);
		expect(r.state.players[0]?.position).toBe(7);
		expect(r.state.players[0]?.credits).toBe(1700);
		expect(r.events).toEqual([
			{ type: "earth-grant", playerId: 0 },
			{ type: "wormhole-warp", playerId: 0, from: 21, to: 7 },
		]);
	});
});

describe("black hole", () => {
	const backToPlayer0 = (s: GameState) => endTurn(endTurn(s));
	it("landing on 14 traps", () => {
		const r = rollDiceAndMove(at(createGame(2), 12), [1, 1]);
		expect(r.state.players[0]).toMatchObject({
			position: 14,
			inBlackHole: true,
			blackHoleTurns: 0,
		});
		expect(r.events).toContainEqual({ type: "blackhole-capture", playerId: 0 });
	});
	it("non-doubles stay, counting attempts", () => {
		const t = rollDiceAndMove(at(createGame(2), 12), [1, 1]).state;
		const stay = rollDiceAndMove(backToPlayer0(t), [1, 2]);
		// current player is player 0 again after two endTurns; trapped roll attempt 1
		expect(stay.state.players[0]).toMatchObject({
			position: 14,
			inBlackHole: true,
			blackHoleTurns: 1,
		});
		expect(stay.events).toEqual([{ type: "blackhole-stay", playerId: 0, attempt: 1 }]);
		expect(stay.path).toEqual([]);
	});
	it("doubles escape and move with normal resolution", () => {
		const t = rollDiceAndMove(at(createGame(2), 12), [1, 1]).state;
		const esc = rollDiceAndMove(backToPlayer0(t), [3, 3]);
		expect(esc.state.players[0]).toMatchObject({
			position: 20,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
		expect(esc.events[0]).toEqual({ type: "blackhole-escape", playerId: 0, method: "doubles" });
		expect(esc.path).toEqual([15, 16, 17, 18, 19, 20]);
	});
	it("paid escape via payBlackHoleEscape deducts 50 and allows roll", () => {
		const t = rollDiceAndMove(at(createGame(2), 12), [1, 1]).state;
		const paid = payBlackHoleEscape(t);
		expect(paid.players[0]).toMatchObject({ inBlackHole: false, credits: 1450, blackHoleTurns: 0 });
		expect(paid.rolledThisTurn).toBe(false);
		expect(rollDiceAndMove(paid, [1, 2]).state.players[0]?.position).toBe(17);
	});
	it("pay is a no-op when not trapped or unaffordable", () => {
		expect(payBlackHoleEscape(createGame(2))).toBeDefined();
		const poor = at(createGame(2), 14, { inBlackHole: true, credits: 40 });
		expect(payBlackHoleEscape(poor)).toBe(poor);
	});
	it("3rd non-double attempt auto-pays when affordable, else stays", () => {
		const base = at(createGame(2), 14, { inBlackHole: true, blackHoleTurns: 2 });
		const paid = rollDiceAndMove(base, [1, 2]);
		expect(paid.state.players[0]).toMatchObject({
			inBlackHole: false,
			credits: 1450,
			blackHoleTurns: 0,
		});
		expect(paid.events).toEqual([{ type: "blackhole-escape", playerId: 0, method: "paid" }]);
		const poor = at(createGame(2), 14, { inBlackHole: true, blackHoleTurns: 2, credits: 49 });
		const stayed = rollDiceAndMove(poor, [1, 2]);
		expect(stayed.state.players[0]).toMatchObject({
			inBlackHole: true,
			blackHoleTurns: 3,
			credits: 49,
		});
	});
	it("doubles on 3rd attempt take precedence over auto-pay", () => {
		const base = at(createGame(2), 14, { inBlackHole: true, blackHoleTurns: 2 });
		const esc = rollDiceAndMove(base, [2, 2]);
		expect(esc.state.players[0]).toMatchObject({ position: 18, inBlackHole: false, credits: 1500 });
	});
});

describe("endTurn", () => {
	it("rotates and wraps 4 -> 0, clearing roll state", () => {
		let s = createGame(4);
		for (let i = 0; i < 4; i++) s = endTurn(s);
		expect(s.currentPlayerIndex).toBe(0);
		const rolled = rollDiceAndMove(s, [1, 2]).state;
		expect(endTurn(rolled)).toMatchObject({
			currentPlayerIndex: 1,
			rolledThisTurn: false,
			lastRoll: null,
		});
	});
});

describe("board", () => {
	it("has 28 unique-indexed spaces with corners at 0/7/14/21", () => {
		expect(BOARD).toHaveLength(28);
		expect(BOARD.map((s) => s.index)).toEqual(Array.from({ length: 28 }, (_, i) => i));
		expect(BOARD[0]).toMatchObject({ kind: "corner", corner: "earth", name: "Earth" });
		expect(BOARD[7]).toMatchObject({ corner: "wormhole-alpha" });
		expect(BOARD[14]).toMatchObject({ corner: "blackhole" });
		expect(BOARD[21]).toMatchObject({ corner: "wormhole-beta" });
		expect(BOARD[27]).toMatchObject({ name: "The Moon" });
	});
	it("counts: 16 properties, 4 galaxies, 2+2 cards, unique names", () => {
		expect(BOARD.filter((s) => s.kind === "property")).toHaveLength(16);
		expect(BOARD.filter((s) => s.kind === "galaxy")).toHaveLength(4);
		expect(BOARD.filter((s) => s.kind === "card" && s.deck === "anomaly")).toHaveLength(2);
		expect(BOARD.filter((s) => s.kind === "card" && s.deck === "subspace")).toHaveLength(2);
		expect(new Set(BOARD.map((s) => s.name)).size).toBe(26); // two card names repeat by deck
		expect(BOARD.every((s) => s.name.length > 0)).toBe(true);
	});
});
