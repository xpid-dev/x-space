import { describe, expect, it } from "vitest";
import { SPACES, spaceAt } from "./board";
import { createGame, endTurn, escapeBlackHole, rollDiceAndMove } from "./game";
import type { GameState } from "./types";

function withPosition(state: GameState, index: number, pos: number, credits = 1500): GameState {
	return {
		...state,
		players: state.players.map((p, i) =>
			i === index ? { ...p, position: pos, credits } : { ...p },
		),
	};
}

function trapped(state: GameState, turns = 0, credits = 1500): GameState {
	return {
		...state,
		players: state.players.map((p, i) =>
			i === 0
				? { ...p, position: 14, inBlackHole: true, blackHoleTurns: turns, credits }
				: { ...p },
		),
	};
}

describe("createGame", () => {
	it.each([2, 3, 4])("creates %i players at Earth with 1500 CR", (n) => {
		const s = createGame(n as 2 | 3 | 4);
		expect(s.players).toHaveLength(n);
		expect(s.players.every((p) => p.position === 0 && p.credits === 1500 && !p.inBlackHole)).toBe(
			true,
		);
		expect(s.currentPlayerIndex).toBe(0);
		expect(s.round).toBe(1);
		expect(s.dice).toBeNull();
	});
	it("rejects invalid player counts", () => {
		expect(() => createGame(1 as never)).toThrow(RangeError);
		expect(() => createGame(5 as never)).toThrow(RangeError);
		expect(() => createGame(0 as never)).toThrow(RangeError);
	});
	it("assigns distinct hulls", () => {
		expect(new Set(createGame(4).players.map((p) => p.hull)).size).toBe(4);
	});
});

describe("board integrity", () => {
	it("has 28 spaces with corners at 0/7/14/21", () => {
		expect(SPACES).toHaveLength(28);
		expect(spaceAt(0)).toMatchObject({ kind: "corner", corner: "earth" });
		expect(spaceAt(7)).toMatchObject({ kind: "corner", corner: "wormhole-alpha" });
		expect(spaceAt(14)).toMatchObject({ kind: "corner", corner: "black-hole" });
		expect(spaceAt(21)).toMatchObject({ kind: "corner", corner: "wormhole-beta" });
		expect(spaceAt(27)).toMatchObject({ kind: "property", name: "The Moon" });
	});
	it("has 16 properties in 8 pairs and 4 galaxies, 2 anomaly + 2 subspace cards", () => {
		const props = SPACES.filter(
			(s): s is (typeof SPACES)[number] & { kind: "property" } => s.kind === "property",
		);
		expect(props).toHaveLength(16);
		expect(new Set(props.map((s) => s.group)).size).toBe(8);
		expect(SPACES.filter((s) => s.kind === "galaxy")).toHaveLength(4);
		expect(SPACES.filter((s) => s.kind === "card" && s.deck === "anomaly")).toHaveLength(2);
		expect(SPACES.filter((s) => s.kind === "card" && s.deck === "subspace")).toHaveLength(2);
		expect(props.every((s) => s.rent.length === 5)).toBe(true);
	});
	it("rent tiers ascend and ids match ring order", () => {
		for (let i = 0; i < SPACES.length; i += 1) expect(SPACES[i]?.id).toBe(i);
		for (const s of SPACES) {
			if (s.kind === "property" || s.kind === "galaxy") {
				expect([...s.rent].sort((a, b) => a - b)).toEqual(s.rent);
				expect(s.price).toBeGreaterThan(0);
			}
		}
	});
});

describe("turn rotation", () => {
	it("endTurn advances and wraps round", () => {
		let s = createGame(2);
		s = endTurn(s);
		expect(s.currentPlayerIndex).toBe(1);
		expect(s.round).toBe(1);
		s = endTurn(s);
		expect(s.currentPlayerIndex).toBe(0);
		expect(s.round).toBe(2);
	});
	it("roll does not advance the turn", () => {
		const r = rollDiceAndMove(createGame(2), [1, 2]);
		expect(r.state.currentPlayerIndex).toBe(0);
		expect(r.state.dice).toEqual([1, 2]);
	});
	it("3-player rotation cycles through all", () => {
		let s = createGame(3);
		const seen = [s.currentPlayerIndex];
		for (let i = 0; i < 3; i += 1) {
			s = endTurn(s);
			seen.push(s.currentPlayerIndex);
		}
		expect(seen).toEqual([0, 1, 2, 0]);
	});
});

describe("movement", () => {
	it("moves clockwise and records every intermediate tile", () => {
		const r = rollDiceAndMove(createGame(2), [2, 3]);
		expect(r.state.players[0]?.position).toBe(5);
		expect(r.path).toEqual([1, 2, 3, 4, 5]);
	});
	it("wraps 26 -> 2 and grants +200", () => {
		const r = rollDiceAndMove(withPosition(createGame(2), 0, 26), [2, 2]);
		expect(r.state.players[0]?.position).toBe(2);
		expect(r.state.players[0]?.credits).toBe(1700);
		expect(r.path).toEqual([27, 0, 1, 2]);
		expect(r.events.some((e) => e.kind === "earth-grant")).toBe(true);
	});
	it("landing exactly on Earth grants +200 once", () => {
		const r = rollDiceAndMove(withPosition(createGame(2), 0, 26), [1, 1]);
		expect(r.state.players[0]?.position).toBe(0);
		expect(r.state.players[0]?.credits).toBe(1700);
		expect(r.events.filter((e) => e.kind === "earth-grant")).toHaveLength(1);
	});
	it("no grant when not crossing Earth", () => {
		const r = rollDiceAndMove(withPosition(createGame(2), 0, 10), [1, 2]);
		expect(r.state.players[0]?.credits).toBe(1500);
	});
	it("rejects invalid dice", () => {
		expect(() => rollDiceAndMove(createGame(2), [0, 3])).toThrow(RangeError);
		expect(() => rollDiceAndMove(createGame(2), [7, 1])).toThrow(RangeError);
	});
	it("uses injected rng when dice omitted", () => {
		const r = rollDiceAndMove(createGame(2), undefined, () => 0.5);
		expect(r.roll).toEqual([4, 4]);
	});
	it("never mutates input state", () => {
		const before = createGame(2);
		const r = rollDiceAndMove(before, [3, 4]);
		expect(before.players[0]?.position).toBe(0);
		expect(r.state.players[0]?.position).toBe(21);
	});
});

describe("wormholes", () => {
	it("Alpha 7 -> 21 with no Earth grant", () => {
		const r = rollDiceAndMove(createGame(2), [3, 4]);
		expect(r.state.players[0]?.position).toBe(21);
		expect(r.state.players[0]?.credits).toBe(1500);
		expect(r.path).toEqual([1, 2, 3, 4, 5, 6, 7, 21]);
		expect(r.events.some((e) => e.kind === "wormhole")).toBe(true);
	});
	it("Beta 21 -> 7 with +200 grant", () => {
		const r = rollDiceAndMove(withPosition(createGame(2), 0, 18), [1, 2]);
		expect(r.state.players[0]?.position).toBe(7);
		expect(r.state.players[0]?.credits).toBe(1700);
		expect(r.path[r.path.length - 1]).toBe(7);
		expect(r.events.filter((e) => e.kind === "earth-grant")).toHaveLength(1);
	});
	it("dice travel crossing Earth plus Beta warp grants twice only when both occur", () => {
		// 26 + 9 = 35 -> 7 dice travel crosses Earth (+200), lands 7 (not 21)
		const r = rollDiceAndMove(withPosition(createGame(2), 0, 26), [4, 5]);
		expect(r.state.players[0]?.position).toBe(21);
		expect(r.state.players[0]?.credits).toBe(1700);
		expect(r.events.filter((e) => e.kind === "earth-grant")).toHaveLength(1);
	});
	it("does not chain warps", () => {
		const r = rollDiceAndMove(createGame(2), [3, 4]);
		expect(r.state.players[0]?.position).toBe(21);
	});
});

describe("black hole", () => {
	it("traps on landing 14", () => {
		const r = rollDiceAndMove(withPosition(createGame(2), 0, 12), [1, 1]);
		expect(r.state.players[0]).toMatchObject({
			position: 14,
			inBlackHole: true,
			blackHoleTurns: 0,
		});
		expect(r.events.some((e) => e.kind === "black-hole-capture")).toBe(true);
	});
	it("doubles escape and move", () => {
		const r = rollDiceAndMove(trapped(createGame(2)), [2, 2]);
		expect(r.state.players[0]).toMatchObject({ position: 18, inBlackHole: false });
		expect(r.path).toEqual([15, 16, 17, 18]);
	});
	it("failed attempts stay and count; 3rd attempt auto-pays and moves", () => {
		const first = rollDiceAndMove(trapped(createGame(2), 0), [1, 2]);
		expect(first.state.players[0]).toMatchObject({
			position: 14,
			inBlackHole: true,
			blackHoleTurns: 1,
		});
		const second = rollDiceAndMove(trapped(createGame(2), 1), [1, 3]);
		expect(second.state.players[0]).toMatchObject({ position: 14, blackHoleTurns: 2 });
		const third = rollDiceAndMove(trapped(createGame(2), 2), [1, 2]);
		expect(third.state.players[0]).toMatchObject({
			position: 17,
			inBlackHole: false,
			credits: 1450,
		});
		expect(third.events.some((e) => e.kind === "paid-escape")).toBe(true);
	});
	it("3rd attempt with insufficient funds stays trapped", () => {
		const r = rollDiceAndMove(trapped(createGame(2), 2, 40), [1, 2]);
		expect(r.state.players[0]).toMatchObject({
			position: 14,
			inBlackHole: true,
			blackHoleTurns: 3,
		});
	});
	it("escapeBlackHole pays 50 and frees; no-op otherwise", () => {
		const freed = escapeBlackHole(trapped(createGame(2)));
		expect(freed.players[0]).toMatchObject({ inBlackHole: false, credits: 1450, position: 14 });
		expect(escapeBlackHole(createGame(2)).players[0]?.credits).toBe(1500);
		expect(escapeBlackHole(trapped(createGame(2), 0, 10)).players[0]?.inBlackHole).toBe(true);
	});
});
