import { describe, expect, it } from "vitest";
import { BOARD } from "./board";
import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from "./game";
import type { GameState } from "./types";

function move(state: GameState, dice: [number, number]) {
	return rollDiceAndMove(state, { dice });
}
function advance(state: GameState, dice: [number, number]) {
	return endTurn(move(state, dice).state);
}

describe("board", () => {
	it("has 28 spaces with corners at 0/7/14/21 and Moon at 27", () => {
		expect(BOARD).toHaveLength(28);
		expect(BOARD.map((s) => s.index)).toEqual([
			0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25,
			26, 27,
		]);
		expect(BOARD[0]?.name).toBe("Earth");
		expect(BOARD[7]?.name).toBe("Wormhole Alpha");
		expect(BOARD[14]?.name).toBe("Black Hole");
		expect(BOARD[21]?.name).toBe("Wormhole Beta");
		expect(BOARD[27]?.name).toBe("The Moon");
		expect(BOARD.filter((s) => s.kind === "property")).toHaveLength(16);
		expect(BOARD.filter((s) => s.kind === "galaxy")).toHaveLength(4);
		expect(BOARD.filter((s) => s.kind === "card")).toHaveLength(4); // 2 anomaly + 2 subspace
	});
});

describe("createGame", () => {
	it.each([2, 3, 4] as const)("creates %i players at Earth with starting credits", (n) => {
		const s = createGame(n);
		expect(s.players).toHaveLength(n);
		expect(s.players.map((p) => p.position)).toEqual([0, 1, 2, 3].slice(0, n).map(() => 0));
		expect(s.players.map((p) => p.credits)).toEqual([0, 1, 2, 3].slice(0, n).map(() => 1500));
		expect(s.players.map((p) => p.hull)).toEqual(
			["vanguard", "cassini", "helios", "aegis"].slice(0, n),
		);
		expect(s.currentPlayerIndex).toBe(0);
		expect(s.hasRolled).toBe(false);
	});
	it("rejects invalid player counts", () => {
		expect(() => createGame(1 as never)).toThrow(RangeError);
		expect(() => createGame(5 as never)).toThrow(RangeError);
	});
});

describe("turn rotation", () => {
	it("rotates and wraps through all players", () => {
		let s = createGame(3);
		s = endTurn(s);
		expect(s.currentPlayerIndex).toBe(1);
		s = endTurn(s);
		expect(s.currentPlayerIndex).toBe(2);
		s = endTurn(s);
		expect(s.currentPlayerIndex).toBe(0);
	});
	it("prevents a second roll before endTurn and keeps index unchanged after roll", () => {
		const out = move(createGame(2), [1, 2]);
		expect(out.state.currentPlayerIndex).toBe(0);
		expect(out.state.hasRolled).toBe(true);
		expect(() => move(out.state, [1, 1])).toThrow(/already rolled/);
		expect(endTurn(out.state).hasRolled).toBe(false);
	});
	it("rejects invalid dice", () => {
		expect(() => move(createGame(2), [0, 3])).toThrow(RangeError);
		expect(() => move(createGame(2), [3, 7])).toThrow(RangeError);
	});
	it("uses injected rng deterministically", () => {
		const seq = [0, 0.999];
		let i = 0;
		const out = rollDiceAndMove(createGame(2), { rng: () => seq[i++] as number });
		expect(out.roll).toEqual([1, 6]);
	});
	it("does not mutate input state", () => {
		const s = createGame(2);
		const snapshot = JSON.stringify(s);
		move(s, [3, 4]);
		expect(JSON.stringify(s)).toBe(snapshot);
	});
});

describe("movement & Earth payout", () => {
	it("moves (pos+roll)%28 and pays only on boundary crossing", () => {
		const out = move(createGame(2), [3, 4]); // 0 -> 7, then warps
		expect(out.state.players[0]?.position).toBe(21);
		expect(out.path).toEqual([1, 2, 3, 4, 5, 6, 7, 21]);
		const noPayout = advance(createGame(2), [1, 2]);
		expect(noPayout.players[0]?.position).toBe(3);
		expect(noPayout.players[0]?.credits).toBe(1500);
	});
	it("wraps 26 -> 2 and pays +200", () => {
		let s = createGame(2);
		s = advance(s, [6, 6]); // 12
		s = advance(s, [1, 2]); // other player 3
		s = advance(s, [6, 6]); // 24
		s = advance(s, [1, 2]);
		s = advance(s, [1, 1]); // 26
		s = advance(s, [1, 2]);
		const out = move(s, [2, 2]); // 26 -> 2
		expect(out.state.players[0]?.position).toBe(2);
		expect(out.state.players[0]?.credits).toBe(1700);
		expect(out.events.some((e) => e.type === "passed-earth")).toBe(true);
	});
	it("landing exactly on Earth pays +200", () => {
		let s = createGame(2);
		s = advance(s, [6, 6]); // 12
		s = advance(s, [1, 2]);
		s = advance(s, [6, 6]); // 24
		s = advance(s, [1, 2]);
		s = advance(s, [2, 2]); // 28 -> 0
		s = advance(s, [1, 2]);
		const p = s.players[0] as { position: number; credits: number };
		expect(p.position).toBe(0);
		expect(p.credits).toBe(1700);
	});
	it("wrap landing on 7 then warping pays once", () => {
		let s = createGame(2);
		s = advance(s, [6, 6]); // 12
		s = advance(s, [1, 2]);
		s = advance(s, [6, 6]); // 24
		s = advance(s, [1, 2]);
		// 24 + 11 = 35 -> 7, warp to 21: one crossing payout
		const out = move(s, [6, 5]);
		expect(out.state.players[0]?.position).toBe(21);
		expect(out.state.players[0]?.credits).toBe(1700);
		expect(out.events.filter((e) => e.type === "passed-earth")).toHaveLength(1);
	});
});

describe("wormholes", () => {
	it("Alpha 7 -> 21 with no payout", () => {
		const out = move(createGame(2), [3, 4]);
		expect(out.state.players[0]?.position).toBe(21);
		expect(out.state.players[0]?.credits).toBe(1500);
		expect(out.events).toContainEqual({ type: "warped", playerId: 0, from: 7, to: 21 });
	});
	it("Beta 21 -> 7 with Earth payout, single warp (no chain back)", () => {
		let s = createGame(2);
		s = advance(s, [3, 4]); // warp to 21
		s = advance(s, [1, 2]);
		s = advance(s, [6, 5]); // 21 -> 4 (+200)
		s = advance(s, [1, 2]);
		s = advance(s, [5, 6]); // 4 -> 15
		s = advance(s, [1, 2]);
		const out = move(s, [3, 3]); // 15 -> 21, warp to 7 (+200)
		expect(out.state.players[0]?.position).toBe(7);
		expect(out.state.players[0]?.credits).toBe(1900);
		expect(out.path[out.path.length - 1]).toBe(7);
		expect(out.events.filter((e) => e.type === "warped")).toHaveLength(1);
	});
});

describe("black hole", () => {
	function trappedState(): GameState {
		let s = createGame(2);
		s = advance(s, [6, 6]); // 12
		s = advance(s, [1, 2]);
		s = advance(s, [1, 1]); // 14 trapped; now player 1's turn
		return s;
	}
	/** State where it is the trapped player's turn again. */
	function trappedTurn(): GameState {
		return endTurn(trappedState());
	}
	/** Trapped player fails a roll, opponent takes a filler turn; back to trapped player. */
	function failAndPass(s: GameState, dice: [number, number]): GameState {
		const afterFail = endTurn(move(s, dice).state);
		return endTurn(move(afterFail, [1, 2]).state);
	}
	it("landing on 14 traps with blackHoleTurns 0", () => {
		const p = trappedState().players[0] as { inBlackHole: boolean; blackHoleTurns: number };
		expect(p.inBlackHole).toBe(true);
		expect(p.blackHoleTurns).toBe(0);
	});
	it("non-doubles trapped roll does not move and increments turns", () => {
		const out = move(trappedTurn(), [2, 3]);
		expect(out.path).toEqual([]);
		expect(out.state.players[0]?.position).toBe(14);
		expect(out.state.players[0]?.blackHoleTurns).toBe(1);
		expect(out.state.players[0]?.inBlackHole).toBe(true);
	});
	it("doubles escape and move normally", () => {
		const out = move(trappedTurn(), [1, 1]);
		expect(out.state.players[0]?.position).toBe(16);
		expect(out.state.players[0]?.inBlackHole).toBe(false);
		expect(out.events).toContainEqual({ type: "escaped", playerId: 0, via: "doubles" });
	});
	it("manual payment deducts 50, clears trap, consumes turn", () => {
		const paid = payBlackHoleEscape(trappedTurn());
		expect(paid.players[0]?.credits).toBe(1450);
		expect(paid.players[0]?.inBlackHole).toBe(false);
		expect(paid.hasRolled).toBe(true);
	});
	it("manual payment throws when not trapped or unaffordable", () => {
		expect(() => payBlackHoleEscape(createGame(2))).toThrow(/not trapped/);
		const broke: GameState = {
			...trappedTurn(),
			players: trappedTurn().players.map((p, i) => (i === 0 ? { ...p, credits: 10 } : p)),
		};
		expect(() => payBlackHoleEscape(broke)).toThrow(/50 credits/);
	});
	it("third failed roll auto-pays 50 if affordable, no move", () => {
		const s = failAndPass(failAndPass(trappedTurn(), [1, 2]), [2, 3]);
		const out = move(s, [3, 4]); // fail 3 -> auto-pay
		expect(out.state.players[0]?.inBlackHole).toBe(false);
		expect(out.state.players[0]?.credits).toBe(1450);
		expect(out.state.players[0]?.position).toBe(14);
		expect(out.path).toEqual([]);
	});
	it("third failed roll stays trapped when broke", () => {
		const base = trappedTurn();
		const poor: GameState = {
			...base,
			players: base.players.map((p, i) => (i === 0 ? { ...p, credits: 10 } : p)),
		};
		const s = failAndPass(failAndPass(poor, [1, 2]), [2, 3]);
		const out = move(s, [3, 4]);
		expect(out.state.players[0]?.inBlackHole).toBe(true);
		expect(out.state.players[0]?.blackHoleTurns).toBe(3);
		expect(out.state.players[0]?.credits).toBe(10);
	});
});
