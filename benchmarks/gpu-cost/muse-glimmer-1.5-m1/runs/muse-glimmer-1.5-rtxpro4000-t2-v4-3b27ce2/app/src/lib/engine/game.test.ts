import { describe, expect, it } from "vitest";
import { BOARD } from "./board.js";
import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from "./game.js";

function at(state: ReturnType<typeof createGame>, id: number, position: number, credits?: number) {
	return {
		...state,
		players: state.players.map((p) =>
			p.id === id ? { ...p, position, credits: credits ?? p.credits } : p,
		),
	};
}

function trappedAt(credits = 1500) {
	let s = at(createGame(2), 0, 12);
	s = rollDiceAndMove(s, [1, 1]).state; // 12 -> 14 trapped
	return { ...s, players: s.players.map((p) => (p.id === 0 ? { ...p, credits } : p)) };
}

describe("board data", () => {
	it("has 28 spaces with corners at 0/7/14/21", () => {
		expect(BOARD).toHaveLength(28);
		expect(BOARD[0]).toMatchObject({ name: "Earth", kind: "corner", corner: "earth" });
		expect(BOARD[7]).toMatchObject({ corner: "wormhole-alpha" });
		expect(BOARD[14]).toMatchObject({ corner: "black-hole" });
		expect(BOARD[21]).toMatchObject({ corner: "wormhole-beta" });
		expect(BOARD[27]).toMatchObject({ name: "The Moon", kind: "property" });
		BOARD.forEach((s, i) => {
			expect(s.index).toBe(i);
		});
	});
});

describe("createGame / endTurn", () => {
	it.each([2, 3, 4])("creates %i players at Earth with 1500 CR", (n) => {
		const s = createGame(n);
		expect(s.players).toHaveLength(n);
		expect(s.players.every((p) => p.position === 0 && p.credits === 1500 && !p.inBlackHole)).toBe(
			true,
		);
		expect(s.currentPlayerIndex).toBe(0);
	});
	it("rejects invalid player counts", () => {
		expect(() => createGame(1)).toThrow(RangeError);
		expect(() => createGame(5)).toThrow(RangeError);
	});
	it("rotates turns", () => {
		let s = createGame(3);
		s = endTurn(s);
		expect(s.currentPlayerIndex).toBe(1);
		s = endTurn(s);
		expect(s.currentPlayerIndex).toBe(2);
		s = endTurn(s);
		expect(s.currentPlayerIndex).toBe(0);
	});
	it("does not mutate input", () => {
		const s = createGame(2);
		const snapshot = JSON.stringify(s);
		rollDiceAndMove(s, [3, 4]);
		expect(JSON.stringify(s)).toBe(snapshot);
	});
});

describe("movement", () => {
	it("moves (pos+total)%28 and reports path", () => {
		const { state, result } = rollDiceAndMove(at(createGame(2), 0, 5), [2, 3]);
		expect(result.path).toEqual([6, 7, 8, 9, 10]);
		expect(state.players[0]?.position).toBe(10);
		expect(result.total).toBe(5);
	});
	it("wraps 26 -> 2 with Earth payout", () => {
		const { state, result } = rollDiceAndMove(at(createGame(2), 0, 26), [2, 2]);
		expect(state.players[0]?.position).toBe(2);
		expect(result.earthPayouts).toBe(1);
		expect(state.players[0]?.credits).toBe(1700);
		expect(result.passedEarth).toBe(true);
	});
	it("pays on landing exactly on Earth", () => {
		const { state, result } = rollDiceAndMove(at(createGame(2), 0, 25), [1, 2]);
		expect(state.players[0]?.position).toBe(0);
		expect(result.earthPayouts).toBe(1);
	});
	it("warps 7 -> 21 without payout, no chain", () => {
		const { state, result } = rollDiceAndMove(at(createGame(2), 0, 0), [3, 4]);
		expect(result.warped).toEqual({ from: 7, to: 21 });
		expect(result.path).toEqual([1, 2, 3, 4, 5, 6, 7, 21]);
		expect(state.players[0]?.position).toBe(21);
		expect(result.earthPayouts).toBe(0);
	});
	it("warps 21 -> 7 with exactly one Earth payout", () => {
		const { state, result } = rollDiceAndMove(at(createGame(2), 0, 19), [1, 1]);
		expect(result.warped).toEqual({ from: 21, to: 7 });
		expect(state.players[0]?.position).toBe(7);
		expect(result.earthPayouts).toBe(1);
		expect(state.players[0]?.credits).toBe(1700);
	});
	it("does not warp when passing through 7 or 21", () => {
		const { state, result } = rollDiceAndMove(at(createGame(2), 0, 6), [2, 3]);
		expect(result.warped).toBeNull();
		expect(state.players[0]?.position).toBe(11);
	});
	it("rejects invalid dice", () => {
		const s = createGame(2);
		expect(() => rollDiceAndMove(s, [0, 3])).toThrow(RangeError);
		expect(() => rollDiceAndMove(s, [3, 7])).toThrow(RangeError);
		expect(() => rollDiceAndMove(s, [2.5, 3])).toThrow(RangeError);
	});
});

describe("Black Hole", () => {
	it("traps on landing at 14", () => {
		const { state, result } = rollDiceAndMove(at(createGame(2), 0, 12), [1, 1]);
		expect(result.trapped).toBe(true);
		expect(state.players[0]).toMatchObject({ inBlackHole: true, blackHoleTurns: 0 });
	});
	it("non-doubles stays put and increments turns", () => {
		const { state, result } = rollDiceAndMove(trappedAt(), [1, 2]);
		expect(state.players[0]).toMatchObject({ position: 14, blackHoleTurns: 1 });
		expect(result.path).toEqual([14]);
		expect(result.escaped).toBe(false);
	});
	it("doubles escape and move full roll", () => {
		const { state, result } = rollDiceAndMove(trappedAt(), [3, 3]);
		expect(result.escaped).toBe(true);
		expect(state.players[0]).toMatchObject({ position: 20, inBlackHole: false, blackHoleTurns: 0 });
	});
	it("auto-pays 50 on the 3rd trapped roll", () => {
		let s = trappedAt();
		s = rollDiceAndMove(s, [1, 2]).state; // turns 1
		s = rollDiceAndMove(s, [1, 3]).state; // turns 2
		const { state, result } = rollDiceAndMove(s, [2, 4]);
		expect(result.autoPaid).toBe(true);
		expect(state.players[0]).toMatchObject({ position: 14, inBlackHole: false, credits: 1450 });
	});
	it("unaffordable auto-pay stays trapped and re-attempts", () => {
		let s = trappedAt(40);
		s = rollDiceAndMove(s, [1, 2]).state;
		s = rollDiceAndMove(s, [1, 3]).state;
		const first = rollDiceAndMove(s, [2, 4]);
		expect(first.state.players[0]).toMatchObject({
			inBlackHole: true,
			credits: 40,
			blackHoleTurns: 3,
		});
		const second = rollDiceAndMove(first.state, [1, 2]);
		expect(second.state.players[0]).toMatchObject({ inBlackHole: true, credits: 40 });
	});
	it("payBlackHoleEscape deducts and frees; no-op when untrapped/unaffordable", () => {
		const freed = payBlackHoleEscape(trappedAt());
		expect(freed.players[0]).toMatchObject({ inBlackHole: false, credits: 1450, position: 14 });
		expect(payBlackHoleEscape(createGame(2)).players[0]?.credits).toBe(1500);
		expect(payBlackHoleEscape(trappedAt(40)).players[0]).toMatchObject({
			inBlackHole: true,
			credits: 40,
		});
	});
});
