import { describe, expect, it } from "vitest";
import { BOARD } from "./board";
import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from "./game";
import type { GameState } from "./types";

function withPosition(state: GameState, index: number, position: number): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === index ? { ...p, position } : p)),
	};
}

function trap(state: GameState): GameState {
	return {
		...state,
		lastRoll: [1, 2] as const,
		players: state.players.map((p, i) =>
			i === state.currentPlayerIndex
				? { ...p, inBlackHole: true, blackHoleTurns: 0, position: 14 }
				: p,
		),
	};
}

describe("createGame", () => {
	it.each([2, 3, 4] as const)("initializes %i players at Earth with 1500 CR", (count) => {
		const state = createGame(count);
		expect(state.players).toHaveLength(count);
		expect(
			state.players.every((p) => p.position === 0 && p.credits === 1500 && !p.inBlackHole),
		).toBe(true);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.turnPhase).toBe("awaitingRoll");
		expect(state.players.map((p) => p.hull)).toEqual(
			["vanguard", "cassini", "helios", "aegis"].slice(0, count),
		);
	});
	it("throws for invalid player counts", () => {
		expect(() => createGame(1 as never)).toThrow(RangeError);
		expect(() => createGame(5 as never)).toThrow(RangeError);
	});
});

describe("BOARD", () => {
	it("has 28 spaces indexed by position with corners at 0/7/14/21", () => {
		expect(BOARD).toHaveLength(28);
		expect(BOARD.every((s, i) => s.index === i)).toBe(true);
		expect(BOARD[0]?.kind).toBe("earth");
		expect(BOARD[7]?.kind).toBe("wormhole");
		expect(BOARD[14]?.kind).toBe("blackhole");
		expect(BOARD[21]?.kind).toBe("wormhole");
		expect(BOARD[27]?.name).toBe("The Moon");
	});
	it("places galaxies at 3/10/17/24, anomaly at 4/18, subspace at 11/25", () => {
		expect(BOARD.filter((s) => s.kind === "galaxy").map((s) => s.index)).toEqual([3, 10, 17, 24]);
		expect(BOARD.filter((s) => s.kind === "anomaly").map((s) => s.index)).toEqual([4, 18]);
		expect(BOARD.filter((s) => s.kind === "subspace").map((s) => s.index)).toEqual([11, 25]);
		expect(BOARD[27]?.kind === "property" && BOARD[27].basePrice).toBe(400);
	});
});

describe("movement", () => {
	it("advances by dice sum and records the stepped path", () => {
		const next = rollDiceAndMove(createGame(2), [3, 4]);
		expect(next.players[0]?.position).toBe(21);
		// 7 warps to 21 (covered below) — path ends at the wormhole entry.
		expect(next.lastMove?.path).toEqual([1, 2, 3, 4, 5, 6, 7]);
		expect(next.turnPhase).toBe("awaitingEndTurn");
	});

	it("wraps 26 → 2 and grants +200 for passing Earth", () => {
		const next = rollDiceAndMove(withPosition(createGame(2), 0, 26), [1, 2]);
		expect(next.players[0]?.position).toBe(1);
		expect(next.players[0]?.credits).toBe(1700);
		expect(next.lastMove?.path).toEqual([27, 0, 1]);
		expect(next.lastMove?.passedEarth).toBe(true);
		expect(next.lastMove?.earthGrant).toBe(200);
	});

	it("grants +200 when landing exactly on Earth", () => {
		const next = rollDiceAndMove(withPosition(createGame(2), 0, 25), [1, 2]);
		expect(next.players[0]?.position).toBe(0);
		expect(next.players[0]?.credits).toBe(1700);
	});

	it("does not grant when moving without crossing Earth", () => {
		const next = rollDiceAndMove(withPosition(createGame(2), 0, 10), [1, 2]);
		expect(next.players[0]?.position).toBe(13);
		expect(next.players[0]?.credits).toBe(1500);
	});

	it("warps Wormhole Alpha 7 → 21 with no Earth grant", () => {
		const next = rollDiceAndMove(withPosition(createGame(2), 0, 5), [1, 1]);
		expect(next.players[0]?.position).toBe(21);
		expect(next.players[0]?.credits).toBe(1500);
		expect(next.lastMove?.warpedFrom).toBe(7);
		expect(next.lastMove?.earthGrant).toBe(0);
	});

	it("warps Wormhole Beta 21 → 7 with +200 and no ping-pong", () => {
		const next = rollDiceAndMove(withPosition(createGame(2), 0, 19), [1, 1]);
		expect(next.players[0]?.position).toBe(7);
		expect(next.players[0]?.credits).toBe(1700);
		expect(next.lastMove?.warpedFrom).toBe(21);
		expect(next.lastMove?.earthGrant).toBe(200);
	});

	it("rotates turns and wraps after the last player", () => {
		let state = createGame(2);
		state = rollDiceAndMove(state, [1, 2]);
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(1);
		state = rollDiceAndMove(state, [1, 2]);
		state = endTurn(state);
		expect(state.currentPlayerIndex).toBe(0);
	});

	it("does not grant an extra turn on doubles", () => {
		const state = endTurn(rollDiceAndMove(createGame(2), [3, 3]));
		expect(state.currentPlayerIndex).toBe(1);
	});

	it("is a no-op on the wrong phase and rejects bad dice", () => {
		const rolled = rollDiceAndMove(createGame(2), [1, 2]);
		expect(rollDiceAndMove(rolled, [1, 1])).toBe(rolled);
		expect(endTurn(createGame(2))).toEqual(createGame(2));
		expect(() => rollDiceAndMove(createGame(2), [0, 3])).toThrow(RangeError);
		expect(() => rollDiceAndMove(createGame(2), [2, 7])).toThrow(RangeError);
	});

	it("never mutates its input", () => {
		const state = createGame(2);
		const next = rollDiceAndMove(state, [1, 2]);
		expect(next).not.toBe(state);
		expect(state.players[0]?.position).toBe(0);
		expect(state.turnPhase).toBe("awaitingRoll");
	});
});

describe("Black Hole", () => {
	it("traps on landing at 14", () => {
		const next = rollDiceAndMove(withPosition(createGame(2), 0, 12), [1, 1]);
		expect(next.players[0]?.position).toBe(14);
		expect(next.players[0]?.inBlackHole).toBe(true);
		expect(next.players[0]?.blackHoleTurns).toBe(0);
		expect(next.lastMove?.trapped).toBe(true);
	});

	it("doubles escape and move normally (landing resolution applies)", () => {
		const next = rollDiceAndMove(trap(createGame(2)), [2, 2]);
		expect(next.players[0]?.inBlackHole).toBe(false);
		expect(next.players[0]?.position).toBe(18);
		expect(next.lastMove?.escaped).toBe(true);
		expect(next.lastMove?.path).toEqual([15, 16, 17, 18]);
	});

	it("failed trapped rolls stay put and count turns", () => {
		const next = rollDiceAndMove(trap(createGame(2)), [1, 2]);
		expect(next.players[0]?.position).toBe(14);
		expect(next.players[0]?.inBlackHole).toBe(true);
		expect(next.players[0]?.blackHoleTurns).toBe(1);
		expect(next.lastMove?.path).toEqual([]);
		expect(next.turnPhase).toBe("awaitingEndTurn");
	});

	it("auto-pays 50 CR and frees on the 3rd failed roll", () => {
		const state = trap(createGame(2));
		const primed: GameState = {
			...state,
			players: state.players.map((p, i) => (i === 0 ? { ...p, blackHoleTurns: 2 } : p)),
		};
		const freed = rollDiceAndMove(primed, [1, 3]);
		expect(freed.players[0]?.inBlackHole).toBe(false);
		expect(freed.players[0]?.blackHoleTurns).toBe(0);
		expect(freed.players[0]?.credits).toBe(1450);
		expect(freed.lastMove?.autoPaid).toBe(true);
	});

	it("paid escape frees without moving and requires awaitingRoll + trapped", () => {
		const state = trap(createGame(2));
		const paid = payBlackHoleEscape(state);
		expect(paid.players[0]?.inBlackHole).toBe(false);
		expect(paid.players[0]?.position).toBe(14);
		expect(paid.players[0]?.credits).toBe(1450);
		expect(paid.turnPhase).toBe("awaitingEndTurn");
		expect(payBlackHoleEscape(paid)).toBe(paid);
		expect(payBlackHoleEscape(createGame(2))).toEqual(createGame(2));
	});

	it("floors credits at 0 on unaffordable escape", () => {
		const poor = trap({
			...createGame(2),
			players: createGame(2).players.map((p, i) => (i === 0 ? { ...p, credits: 30 } : p)),
		});
		expect(payBlackHoleEscape(poor).players[0]?.credits).toBe(0);
	});
});
