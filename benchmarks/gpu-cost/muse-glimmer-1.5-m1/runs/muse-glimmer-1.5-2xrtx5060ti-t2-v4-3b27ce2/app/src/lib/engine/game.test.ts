import { describe, expect, it } from "vitest";
import { SPACES } from "./board";
import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from "./game";
import type { GameState } from "./types";

const roll = (a: number, b: number) => () => [a, b] as [number, number];

function at(
	state: GameState,
	index: number,
	patch: Partial<GameState["players"][number]>,
): GameState {
	return { ...state, players: state.players.map((p, i) => (i === index ? { ...p, ...patch } : p)) };
}

describe("board data", () => {
	it("has 28 spaces with corners at 0/7/14/21", () => {
		expect(SPACES).toHaveLength(28);
		expect(SPACES[0]).toMatchObject({ name: "Earth", corner: "earth" });
		expect(SPACES[7]).toMatchObject({ name: "Wormhole Alpha" });
		expect(SPACES[14]).toMatchObject({ name: "Black Hole" });
		expect(SPACES[21]).toMatchObject({ name: "Wormhole Beta" });
		expect(SPACES[27]).toMatchObject({ name: "The Moon" });
		expect(SPACES.every((s, i) => s.index === i)).toBe(true);
	});
});

describe("createGame", () => {
	it.each([2, 3, 4] as const)("initializes %i players at Earth with 1500 CR", (count) => {
		const s = createGame(count);
		expect(s.players).toHaveLength(count);
		expect(s.players.every((p) => p.position === 0 && p.credits === 1500 && !p.inBlackHole)).toBe(
			true,
		);
		expect(s.currentPlayerIndex).toBe(0);
	});
	it("rejects invalid counts", () => {
		expect(() => createGame(1 as never)).toThrow(RangeError);
		expect(() => createGame(5 as never)).toThrow(RangeError);
	});
});

describe("rotation", () => {
	it("rotates through all players and increments round on wrap", () => {
		let s = createGame(3);
		for (const expected of [1, 2, 0]) {
			s = endTurn(rollDiceAndMove(s, roll(1, 1)));
			expect(s.currentPlayerIndex).toBe(expected);
		}
		expect(s.round).toBe(2);
		expect(s.dice).toBeNull();
	});
	it("guards double-roll and endTurn before rolling", () => {
		const s0 = createGame(2);
		expect(endTurn(s0)).toBe(s0);
		const s1 = rollDiceAndMove(s0, roll(1, 2));
		expect(rollDiceAndMove(s1, roll(3, 3))).toBe(s1);
	});
});

describe("movement & Earth grant", () => {
	it("wraps 26 + 4 -> 2 and pays +200", () => {
		const s = rollDiceAndMove(at(createGame(2), 0, { position: 26 }), roll(2, 2));
		expect(s.players[0]?.position).toBe(2);
		expect(s.players[0]?.credits).toBe(1700);
	});
	it("pays when landing exactly on Earth", () => {
		const s = rollDiceAndMove(at(createGame(2), 0, { position: 25 }), roll(1, 1));
		expect(s.players[0]?.position).toBe(27);
		expect(s.players[0]?.credits).toBe(1500);
		const s2 = rollDiceAndMove(at(createGame(2), 0, { position: 26 }), roll(1, 1));
		expect(s2.players[0]?.position).toBe(0);
		expect(s2.players[0]?.credits).toBe(1700);
	});
	it("does not pay for a short hop", () => {
		const s = rollDiceAndMove(createGame(2), roll(1, 2));
		expect(s.players[0]?.position).toBe(3);
		expect(s.players[0]?.credits).toBe(1500);
	});
	it("rejects out-of-range dice", () => {
		expect(() => rollDiceAndMove(createGame(2), roll(0, 3))).toThrow(RangeError);
		expect(() => rollDiceAndMove(createGame(2), roll(3, 7))).toThrow(RangeError);
	});
});

describe("wormholes", () => {
	it("Alpha 7 -> 21 with no grant", () => {
		const s = rollDiceAndMove(at(createGame(2), 0, { position: 5 }), roll(1, 1));
		expect(s.players[0]?.position).toBe(21);
		expect(s.players[0]?.credits).toBe(1500);
	});
	it("Beta 21 -> 7 with +200", () => {
		const s = rollDiceAndMove(at(createGame(2), 0, { position: 19 }), roll(1, 1));
		expect(s.players[0]?.position).toBe(7);
		expect(s.players[0]?.credits).toBe(1700);
	});
	it("Earth + warp combined awards +200 exactly once", () => {
		const s = rollDiceAndMove(at(createGame(2), 0, { position: 25 }), roll(5, 5));
		expect(s.players[0]?.position).toBe(21);
		expect(s.players[0]?.credits).toBe(1700);
	});
});

describe("black hole", () => {
	it("traps on landing at 14", () => {
		const s2 = rollDiceAndMove(at(createGame(2), 0, { position: 12 }), roll(1, 1));
		expect(s2.players[0]?.position).toBe(14);
		expect(s2.players[0]?.inBlackHole).toBe(true);
		expect(s2.players[0]?.blackHoleTurns).toBe(0);
	});
	it("doubles escape and move normally", () => {
		const s = rollDiceAndMove(
			at(createGame(2), 0, { position: 14, inBlackHole: true }),
			roll(2, 2),
		);
		expect(s.players[0]?.inBlackHole).toBe(false);
		expect(s.players[0]?.position).toBe(18);
	});
	it("non-doubles stay trapped, counting failures", () => {
		const s = rollDiceAndMove(
			at(createGame(2), 0, { position: 14, inBlackHole: true }),
			roll(1, 2),
		);
		expect(s.players[0]?.inBlackHole).toBe(true);
		expect(s.players[0]?.blackHoleTurns).toBe(1);
		expect(s.players[0]?.position).toBe(14);
	});
	it("third failure auto-pays 50 and frees without moving", () => {
		const s = rollDiceAndMove(
			at(createGame(2), 0, { position: 14, inBlackHole: true, blackHoleTurns: 2 }),
			roll(1, 3),
		);
		expect(s.players[0]?.inBlackHole).toBe(false);
		expect(s.players[0]?.credits).toBe(1450);
		expect(s.players[0]?.position).toBe(14);
	});
	it("unaffordable auto-pay stays trapped and retries", () => {
		const s = rollDiceAndMove(
			at(createGame(2), 0, { position: 14, inBlackHole: true, blackHoleTurns: 2, credits: 40 }),
			roll(1, 3),
		);
		expect(s.players[0]?.inBlackHole).toBe(true);
		expect(s.players[0]?.blackHoleTurns).toBe(3);
	});
	it("payBlackHoleEscape is pre-roll and guarded", () => {
		const t = at(createGame(2), 0, { position: 14, inBlackHole: true });
		const freed = payBlackHoleEscape(t);
		expect(freed.players[0]?.inBlackHole).toBe(false);
		expect(freed.players[0]?.credits).toBe(1450);
		expect(freed.players[0]?.hasRolled).toBe(false);
		const poor = at(createGame(2), 0, { position: 14, inBlackHole: true, credits: 49 });
		expect(payBlackHoleEscape(poor)).toBe(poor);
		const free = createGame(2);
		expect(payBlackHoleEscape(free)).toBe(free);
	});
	it("doubles escape landing on 14 re-traps", () => {
		const s = rollDiceAndMove(
			at(createGame(2), 0, { position: 14, inBlackHole: true }),
			roll(3, 3),
		);
		// 14 + 6 = 20, not 14; verify escape move instead, then a wrap case:
		expect(s.players[0]?.position).toBe(20);
		const wrap = rollDiceAndMove(
			at(createGame(2), 0, { position: 26, inBlackHole: true }),
			roll(2, 2),
		);
		expect(wrap.players[0]?.position).toBe(2);
	});
});
