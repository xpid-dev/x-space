import { describe, expect, it } from "vitest";
import { BOARD, spaceAt } from "./board";
import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from "./game";
import type { DiceRoller, GameState } from "./types";

function rollerFor(...rolls: [number, number][]): DiceRoller {
	let i = 0;
	return () => {
		const roll = rolls[i];
		i += 1;
		if (!roll) throw new Error("Test roller exhausted");
		return roll;
	};
}

function at(state: GameState, position: number, credits = 1500): GameState {
	return {
		...state,
		players: state.players.map((p, i) => (i === 0 ? { ...p, position, credits } : p)),
	};
}

function trappedState(credits = 1500, turns = 0): GameState {
	const s = createGame(2);
	return {
		...s,
		players: s.players.map((p, i) =>
			i === 0 ? { ...p, position: 14, inBlackHole: true, blackHoleTurns: turns, credits } : p,
		),
	};
}

describe("board", () => {
	it("has 28 spaces with corners at 0/7/14/21 and Moon at 27", () => {
		expect(BOARD).toHaveLength(28);
		expect(spaceAt(0).kind).toBe("earth");
		expect(spaceAt(7)).toMatchObject({ kind: "wormhole", destination: 21 });
		expect(spaceAt(14).kind).toBe("blackhole");
		expect(spaceAt(21)).toMatchObject({ kind: "wormhole", destination: 7 });
		expect(spaceAt(27)).toMatchObject({ kind: "property", name: "The Moon" });
		expect(BOARD.every((s, i) => s.index === i)).toBe(true);
	});
});

describe("createGame", () => {
	it.each([2, 3, 4])("initializes %i players at Earth with 1500 CR", (count) => {
		const s = createGame(count as 2 | 3 | 4);
		expect(s.players).toHaveLength(count);
		expect(s.players.every((p) => p.position === 0 && p.credits === 1500 && !p.inBlackHole)).toBe(
			true,
		);
		expect(s.currentPlayerIndex).toBe(0);
		expect(s.dice).toBeNull();
	});
	it.each([0, 1, 5, 2.5, Number.NaN])("rejects invalid player count %s", (count) => {
		expect(() => createGame(count as 2)).toThrow(RangeError);
	});
});

describe("turn rotation", () => {
	it.each([2, 3, 4])("endTurn rotates modulo %i players", (count) => {
		let s = createGame(count as 2 | 3 | 4);
		for (let i = 0; i < count; i++) {
			expect(s.currentPlayerIndex).toBe(i);
			s = endTurn(s);
		}
		expect(s.currentPlayerIndex).toBe(0);
	});
	it("endTurn clears dice and does not increment turnCount", () => {
		const rolled = rollDiceAndMove(createGame(2), rollerFor([2, 3]));
		const ended = endTurn(rolled.state);
		expect(ended.dice).toBeNull();
		expect(ended.turnCount).toBe(rolled.state.turnCount);
	});
	it("does not grant an extra turn on doubles", () => {
		const rolled = rollDiceAndMove(createGame(2), rollerFor([3, 3]));
		expect(rolled.state.currentPlayerIndex).toBe(0);
	});
});

describe("movement", () => {
	it("moves by the dice total and records the stepped path", () => {
		const r = rollDiceAndMove(createGame(2), rollerFor([2, 3]));
		expect(r.dice).toMatchObject({ total: 5, doubles: false });
		expect(r.path).toEqual([1, 2, 3, 4, 5]);
		expect(r.state.players[0]?.position).toBe(5);
		expect(r.warpedFrom).toBeNull();
		expect(r.earthGrant).toBe(0);
	});
	it("wraps 26 -> 2 and grants +200 exactly once", () => {
		const r = rollDiceAndMove(at(createGame(2), 26), rollerFor([2, 2]));
		// doubles, but movement is normal; path wraps through 0
		expect(r.path).toEqual([27, 0, 1, 2]);
		expect(r.state.players[0]?.position).toBe(2);
		expect(r.earthGrant).toBe(200);
		expect(r.state.players[0]?.credits).toBe(1700);
	});
	it("grants +200 when landing exactly on Earth", () => {
		const r = rollDiceAndMove(at(createGame(2), 25), rollerFor([1, 2]));
		expect(r.state.players[0]?.position).toBe(0);
		expect(r.earthGrant).toBe(200);
	});
	it("passing wormholes or the Black Hole has no effect", () => {
		const overWormhole = rollDiceAndMove(at(createGame(2), 6), rollerFor([2, 2]));
		expect(overWormhole.state.players[0]?.position).toBe(10);
		expect(overWormhole.warpedFrom).toBeNull();
		const overHole = rollDiceAndMove(at(createGame(2), 13), rollerFor([2, 2]));
		expect(overHole.state.players[0]?.position).toBe(17);
		expect(overHole.state.players[0]?.inBlackHole).toBe(false);
	});
	it("is pure: input state is unchanged", () => {
		const s = createGame(2);
		rollDiceAndMove(s, rollerFor([1, 1]));
		expect(s.players[0]?.position).toBe(0);
		expect(s.dice).toBeNull();
		expect(s.turnCount).toBe(0);
	});
	it("rejects out-of-range dice", () => {
		expect(() => rollDiceAndMove(createGame(2), () => [0, 3] as [number, number])).toThrow(
			RangeError,
		);
		expect(() => rollDiceAndMove(createGame(2), () => [7, 1] as [number, number])).toThrow(
			RangeError,
		);
	});
});

describe("wormholes", () => {
	it("Alpha 7 -> 21 with no Earth grant, single-shot", () => {
		const r = rollDiceAndMove(at(createGame(2), 5), rollerFor([1, 1]));
		expect(r.path).toEqual([6, 7]);
		expect(r.warpedFrom).toBe(7);
		expect(r.state.players[0]?.position).toBe(21);
		expect(r.earthGrant).toBe(0);
	});
	it("Beta 21 -> 7 passing Earth grants +200 exactly once", () => {
		const r = rollDiceAndMove(at(createGame(2), 19), rollerFor([1, 1]));
		expect(r.warpedFrom).toBe(21);
		expect(r.state.players[0]?.position).toBe(7);
		expect(r.earthGrant).toBe(200);
		expect(r.state.players[0]?.credits).toBe(1700);
	});
});

describe("black hole", () => {
	it("landing on 14 traps the player", () => {
		const r = rollDiceAndMove(at(createGame(2), 12), rollerFor([1, 1]));
		expect(r.state.players[0]).toMatchObject({
			position: 14,
			inBlackHole: true,
			blackHoleTurns: 0,
		});
		expect(r.trapped).toBe(true);
	});
	it("non-doubles stay trapped and count turns", () => {
		const r = rollDiceAndMove(trappedState(), rollerFor([1, 2]));
		expect(r.state.players[0]).toMatchObject({
			position: 14,
			inBlackHole: true,
			blackHoleTurns: 1,
		});
		expect(r.trapped).toBe(true);
		expect(r.path).toEqual([14]);
	});
	it("doubles frees the player and moves by the roll", () => {
		const r = rollDiceAndMove(trappedState(), rollerFor([2, 2]));
		expect(r.escaped).toBe(true);
		expect(r.state.players[0]).toMatchObject({
			position: 18,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
	});
	it("doubles takes precedence over the 3rd-roll auto-pay (no fee)", () => {
		const r = rollDiceAndMove(trappedState(1500, 2), rollerFor([1, 1]));
		expect(r.escaped).toBe(true);
		expect(r.autoPaid).toBe(false);
		expect(r.state.players[0]?.credits).toBe(1500);
		expect(r.state.players[0]?.position).toBe(16);
	});
	it("3rd trapped roll auto-pays 50 CR and frees in place without moving", () => {
		const r = rollDiceAndMove(trappedState(1500, 2), rollerFor([1, 2]));
		expect(r.autoPaid).toBe(true);
		expect(r.state.players[0]).toMatchObject({
			position: 14,
			inBlackHole: false,
			blackHoleTurns: 0,
			credits: 1450,
		});
	});
	it("broke player stays trapped on 3rd roll and retries later", () => {
		const r = rollDiceAndMove(trappedState(40, 2), rollerFor([1, 2]));
		expect(r.trapped).toBe(true);
		expect(r.state.players[0]).toMatchObject({ inBlackHole: true, credits: 40, blackHoleTurns: 3 });
		const retry = rollDiceAndMove(r.state, rollerFor([1, 3]));
		expect(retry.trapped).toBe(true);
		expect(retry.state.players[0]?.blackHoleTurns).toBe(4);
	});
	it("payBlackHoleEscape frees in place for 50 CR", () => {
		const paid = payBlackHoleEscape(trappedState());
		expect(paid.players[0]).toMatchObject({
			position: 14,
			inBlackHole: false,
			blackHoleTurns: 0,
			credits: 1450,
		});
	});
	it("payBlackHoleEscape throws when free or unaffordable", () => {
		expect(() => payBlackHoleEscape(createGame(2))).toThrow(Error);
		expect(() => payBlackHoleEscape(trappedState(49))).toThrow(Error);
	});
	it("re-landing on 14 after a doubles escape re-traps", () => {
		// Trap, then doubles move is impossible to land on 14 from 14 with 2-12,
		// so verify via a fresh trap from 13 instead: covered above; here assert
		// a doubles escape from 14 by 6+6 lands on 26, then a later roll re-traps.
		const escaped = rollDiceAndMove(trappedState(), rollerFor([6, 6]));
		expect(escaped.state.players[0]?.position).toBe(26);
		const retrapped = rollDiceAndMove(at(escaped.state, 12), rollerFor([1, 1]));
		expect(retrapped.state.players[0]?.inBlackHole).toBe(true);
	});
});
