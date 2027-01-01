import { describe, expect, it } from "vitest";
import { BOARD } from "./board";
import { createGame, endTurn, payBlackHoleFuel, rollDiceAndMove } from "./game";
import type { GameState, Player } from "./types";

const dice = (a: number, b: number) => () => [a, b] as const;

/** Place the current player at `position` (and optionally override fields), ready to roll. */
function at(state: GameState, position: number, patch: Partial<Player> = {}): GameState {
	const players = state.players.map((p, i) =>
		i === state.currentPlayerIndex ? { ...p, position, ...patch } : p,
	);
	return { ...state, phase: "awaiting-roll", players };
}

function rollFrom(state: GameState, position: number, a: number, b: number) {
	return rollDiceAndMove(at(state, position), dice(a, b));
}

describe("createGame", () => {
	it.each([2, 3, 4])("initializes %i players at Earth with 1500 CR", (n) => {
		const s = createGame(n as 2 | 3 | 4);
		expect(s.players).toHaveLength(n);
		expect(s.players.every((p) => p.position === 0 && p.credits === 1500 && !p.inBlackHole)).toBe(
			true,
		);
		expect(s.currentPlayerIndex).toBe(0);
		expect(s.phase).toBe("awaiting-roll");
		expect(new Set(s.players.map((p) => p.hull)).size).toBe(n);
	});
	it("rejects invalid player counts", () => {
		expect(() => createGame(1 as never)).toThrow(RangeError);
		expect(() => createGame(5 as never)).toThrow(RangeError);
		expect(() => createGame(2.5 as never)).toThrow(RangeError);
	});
	it("honours a custom starting credit reserve", () => {
		expect(createGame(2, 900).players[0]?.credits).toBe(900);
	});
});

describe("turn rotation", () => {
	it.each([2, 3, 4])("rotates through %i players and wraps to first", (n) => {
		let s = createGame(n as 2 | 3 | 4);
		for (let turn = 0; turn < n; turn++) {
			expect(s.currentPlayerIndex).toBe(turn % n);
			s = rollDiceAndMove(s, dice(1, 2)).state;
			expect(s.phase).toBe("awaiting-end-turn");
			const ended = endTurn(s);
			expect(ended.accepted).toBe(true);
			s = ended.state;
			expect(s.phase).toBe("awaiting-roll");
			expect(s.lastRoll).toBeNull();
		}
		expect(s.currentPlayerIndex).toBe(0);
	});
	it("rejects endTurn before a roll and rolls when phase forbids", () => {
		const s = createGame(2);
		expect(endTurn(s).accepted).toBe(false);
		const rolled = rollDiceAndMove(s, dice(1, 2));
		expect(rollDiceAndMove(rolled.state, dice(1, 1)).accepted).toBe(false);
	});
	it("rejects invalid injected dice", () => {
		expect(() => rollDiceAndMove(createGame(2), dice(0, 3))).toThrow(RangeError);
		expect(() => rollDiceAndMove(createGame(2), dice(7, 1))).toThrow(RangeError);
		expect(() => rollDiceAndMove(createGame(2), dice(1.5, 2))).toThrow(RangeError);
	});
	it("does not mutate input state", () => {
		const s = createGame(2);
		const snapshot = JSON.stringify(s);
		rollDiceAndMove(s, dice(3, 4));
		expect(JSON.stringify(s)).toBe(snapshot);
	});
});

describe("movement and Earth grant", () => {
	it("advances clockwise and reports the stepped path", () => {
		const r = rollFrom(createGame(2), 3, 2, 3);
		expect(r.accepted).toBe(true);
		expect(r.path).toEqual([4, 5, 6, 7, 8]);
		expect(r.state.players[0]?.position).toBe(8); // passes 7 without warping
	});
	it("wraps 26 -> 2 and grants +200 once", () => {
		const r = rollFrom(createGame(2), 26, 1, 3);
		expect(r.path).toEqual([27, 0, 1, 2]);
		expect(r.state.players[0]?.position).toBe(2);
		expect(r.state.players[0]?.credits).toBe(1700);
		expect(r.effects).toContainEqual({ type: "earth-grant", amount: 200, via: "pass" });
	});
	it("grants +200 when landing exactly on Earth", () => {
		const r = rollFrom(createGame(2), 25, 2, 3);
		expect(r.path).toEqual([26, 27, 0, 1, 2]);
		const landing = rollFrom(createGame(2), 26, 1, 1);
		expect(landing.path).toEqual([27, 0]);
		expect(landing.state.players[0]?.credits).toBe(1700);
		expect(landing.effects).toContainEqual({ type: "earth-grant", amount: 200, via: "land" });
	});
	it("does not grant when the ring is not crossed", () => {
		const r = rollFrom(createGame(2), 3, 1, 1);
		expect(r.state.players[0]?.credits).toBe(1500);
		expect(r.effects).not.toContainEqual(expect.objectContaining({ type: "earth-grant" }));
	});
	it("doubles grant no extra turn outside the Black Hole", () => {
		const r = rollFrom(createGame(2), 3, 3, 3);
		expect(r.state.phase).toBe("awaiting-end-turn");
	});
});

describe("wormholes", () => {
	it("Alpha 7 warps to 21 with no Earth grant and no chaining", () => {
		const r = rollFrom(createGame(2), 5, 1, 1);
		expect(r.path).toEqual([6, 7]);
		expect(r.state.players[0]?.position).toBe(21);
		expect(r.state.players[0]?.credits).toBe(1500);
		expect(r.effects).toContainEqual({ type: "warp", from: 7, to: 21, earthGrant: false });
	});
	it("Beta 21 warps to 7 and collects the Earth grant", () => {
		const r = rollFrom(createGame(2), 19, 1, 1);
		expect(r.path).toEqual([20, 21]);
		expect(r.state.players[0]?.position).toBe(7);
		expect(r.state.players[0]?.credits).toBe(1700);
		expect(r.effects).toContainEqual({ type: "warp", from: 21, to: 7, earthGrant: true });
	});
	it("passing through a wormhole does not warp", () => {
		const r = rollFrom(createGame(2), 6, 2, 2);
		expect(r.path).toEqual([7, 8, 9, 10]);
		expect(r.state.players[0]?.position).toBe(10);
		expect(r.effects).not.toContainEqual(expect.objectContaining({ type: "warp" }));
	});
});

describe("Black Hole", () => {
	it("landing on 14 traps the ship", () => {
		const r = rollFrom(createGame(2), 12, 1, 1);
		expect(r.state.players[0]).toMatchObject({
			position: 14,
			inBlackHole: true,
			blackHoleTurns: 0,
		});
		expect(r.effects).toContainEqual({ type: "trapped" });
	});
	it("non-doubles fail escape and increment attempts without moving", () => {
		const trapped = at(createGame(2), 14, { inBlackHole: true, blackHoleTurns: 0 });
		const failed = rollDiceAndMove(trapped, dice(1, 2));
		expect(failed.state.players[0]).toMatchObject({
			position: 14,
			inBlackHole: true,
			blackHoleTurns: 1,
		});
		expect(failed.effects).toContainEqual({ type: "failed-escape" });
	});
	it("doubles escape and move from the Black Hole", () => {
		const trapped = at(createGame(2), 14, { inBlackHole: true });
		const escaped = rollDiceAndMove(trapped, dice(2, 2));
		expect(escaped.state.players[0]).toMatchObject({
			position: 18,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
		expect(escaped.path).toEqual([15, 16, 17, 18]);
		expect(escaped.effects).toContainEqual({ type: "escaped", via: "doubles" });
	});
	it("escape move advances up to 12 sectors from the Black Hole", () => {
		const trapped = at(createGame(2), 14, { inBlackHole: true });
		const escaped = rollDiceAndMove(trapped, dice(6, 6));
		expect(escaped.state.players[0]?.position).toBe(26);
		expect(escaped.path).toHaveLength(12);
	});
	it("voluntary fuel payment escapes without moving", () => {
		const trapped = at(createGame(2), 14, { inBlackHole: true });
		const paid = payBlackHoleFuel(trapped);
		expect(paid.accepted).toBe(true);
		expect(paid.state.players[0]).toMatchObject({
			position: 14,
			credits: 1450,
			inBlackHole: false,
		});
		expect(paid.state.phase).toBe("awaiting-end-turn");
	});
	it("fuel payment is rejected when not trapped, unaffordable, or post-roll", () => {
		expect(payBlackHoleFuel(createGame(2)).accepted).toBe(false);
		const poor = at(createGame(2), 14, { inBlackHole: true, credits: 40 });
		expect(payBlackHoleFuel(poor).accepted).toBe(false);
		const rolled = rollFrom(createGame(2), 12, 1, 1).state;
		expect(payBlackHoleFuel(rolled).accepted).toBe(false); // already awaiting-end-turn
	});
	it("auto-pays fuel on the third failed attempt when affordable", () => {
		const trapped = at(createGame(2), 14, { inBlackHole: true, blackHoleTurns: 2 });
		const r = rollDiceAndMove(trapped, dice(1, 3));
		expect(r.state.players[0]).toMatchObject({
			credits: 1450,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
		expect(r.effects).toContainEqual({ type: "fuel-auto-pay", amount: 50 });
	});
	it("stays trapped when auto-pay is unaffordable and retries next attempt", () => {
		const trapped = at(createGame(2), 14, { inBlackHole: true, blackHoleTurns: 2, credits: 30 });
		const r = rollDiceAndMove(trapped, dice(1, 3));
		expect(r.state.players[0]).toMatchObject({ credits: 30, inBlackHole: true });
	});
});

describe("board data", () => {
	it("has 28 spaces in ring order with corners at 0/7/14/21 and Moon at 27", () => {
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
	it("has 16 properties, 4 galaxies and 4 card spaces", () => {
		expect(BOARD.filter((s) => s.kind === "property")).toHaveLength(16);
		expect(BOARD.filter((s) => s.kind === "galaxy")).toHaveLength(4);
		expect(BOARD.filter((s) => s.kind === "card")).toHaveLength(4);
		expect(BOARD.filter((s) => s.kind === "corner")).toHaveLength(4);
	});
	it("every property has price and 4 rent tiers", () => {
		for (const s of BOARD) {
			if (s.kind === "property" || s.kind === "galaxy") {
				expect(s.price).toBeGreaterThan(0);
				expect(s.rentTiers).toHaveLength(4);
			}
		}
	});
});
