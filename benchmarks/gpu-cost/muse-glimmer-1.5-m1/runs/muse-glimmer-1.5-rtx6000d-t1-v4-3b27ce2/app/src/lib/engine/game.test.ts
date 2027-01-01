import { describe, expect, it } from "vitest";
import { BOARD } from "./board";
import { createGame, endTurn, payBlackHoleFuel, rollDiceAndMove } from "./game";
import type { GameState, Player } from "./types";

function withPlayer(state: GameState, patch: Partial<Player>): GameState {
	const p = state.players[0];
	if (!p) throw new Error("no player");
	return { ...state, players: [{ ...p, ...patch }, ...state.players.slice(1)] };
}
function deepFreeze<T>(value: T): T {
	if (value && typeof value === "object") {
		for (const child of Object.values(value)) deepFreeze(child);
		Object.freeze(value);
	}
	return value;
}

describe("BOARD", () => {
	it("has 28 spaces indexed 0-27 with corners at 0/7/14/21", () => {
		expect(BOARD).toHaveLength(28);
		BOARD.forEach((s, i) => {
			expect(s.index).toBe(i);
		});
		expect(BOARD[0]).toMatchObject({ kind: "corner", corner: "earth", name: "Earth" });
		expect(BOARD[7]).toMatchObject({ kind: "corner", corner: "wormhole-alpha" });
		expect(BOARD[14]).toMatchObject({ kind: "corner", corner: "black-hole" });
		expect(BOARD[21]).toMatchObject({ kind: "corner", corner: "wormhole-beta" });
		expect(BOARD[27]).toMatchObject({ kind: "property", name: "The Moon" });
	});
	it("has 16 properties in 8 ascending pairs and 4 galaxies / 4 cards", () => {
		const props = BOARD.filter((s) => s.kind === "property");
		expect(props).toHaveLength(16);
		for (let pair = 0; pair < 8; pair++) {
			const first = props[pair * 2];
			const second = props[pair * 2 + 1];
			if (first?.kind !== "property" || second?.kind !== "property") throw new Error("pair");
			expect(first.group).toBe(second.group);
			expect(second.price).toBeGreaterThan(first.price);
			expect(first.rent.starbase).toBeGreaterThan(first.rent.base);
		}
		expect(BOARD.filter((s) => s.kind === "galaxy")).toHaveLength(4);
		expect(BOARD.filter((s) => s.kind === "card")).toHaveLength(4);
	});
});

describe("createGame", () => {
	it.each([2, 3, 4])("creates %i players at Earth with 1500 CR", (count) => {
		const g = createGame(count as 2 | 3 | 4);
		expect(g.players).toHaveLength(count);
		expect(g.players.every((p) => p.position === 0 && p.credits === 1500 && !p.inBlackHole)).toBe(
			true,
		);
		expect(new Set(g.players.map((p) => p.hull)).size).toBe(count);
		expect(g.currentPlayerIndex).toBe(0);
		expect(g.round).toBe(1);
	});
	it("throws for invalid counts", () => {
		expect(() => createGame(1 as 2)).toThrow(RangeError);
		expect(() => createGame(5 as 2)).toThrow(RangeError);
	});
});

describe("movement", () => {
	it("rotates turns and wraps the round", () => {
		let g = createGame(2);
		g = endTurnAfterRoll(g, [1, 2]);
		expect(g.currentPlayerIndex).toBe(1);
		expect(g.round).toBe(1);
		g = endTurnAfterRoll(g, [1, 2]);
		expect(g.currentPlayerIndex).toBe(0);
		expect(g.round).toBe(2);
	});
	it("wraps 26 -> 2 and grants +200", () => {
		const g = rollDiceAndMove(withPlayer(createGame(2), { position: 26 }), [1, 3]);
		expect(g.players[0]?.position).toBe(2);
		expect(g.players[0]?.credits).toBe(1700);
		expect(g.lastMove?.grantedEarth).toBe(true);
		expect(g.lastMove?.path).toEqual([27, 0, 1, 2]);
	});
	it("grants +200 landing exactly on Earth", () => {
		const g = rollDiceAndMove(withPlayer(createGame(2), { position: 25 }), [1, 2]);
		expect(g.players[0]?.position).toBe(0);
		expect(g.players[0]?.credits).toBe(1700);
	});
	it("does not grant when passing no Earth", () => {
		const g = rollDiceAndMove(withPlayer(createGame(2), { position: 3 }), [1, 2]);
		expect(g.players[0]?.position).toBe(6);
		expect(g.players[0]?.credits).toBe(1500);
	});
	it("warps Alpha 7 -> 21 with no grant", () => {
		const g = rollDiceAndMove(withPlayer(createGame(2), { position: 4 }), [1, 2]);
		expect(g.players[0]?.position).toBe(21);
		expect(g.players[0]?.credits).toBe(1500);
		expect(g.lastMove).toMatchObject({ warpedFrom: 7, grantedEarth: false });
		expect(g.lastMove?.path).toEqual([5, 6, 7, 21]);
	});
	it("warps Beta 21 -> 7 with +200 grant", () => {
		const g = rollDiceAndMove(withPlayer(createGame(2), { position: 18 }), [1, 2]);
		expect(g.players[0]?.position).toBe(7);
		expect(g.players[0]?.credits).toBe(1700);
		expect(g.lastMove).toMatchObject({ warpedFrom: 21, grantedEarth: true });
	});
	it("passing through a wormhole has no effect", () => {
		const g = rollDiceAndMove(withPlayer(createGame(2), { position: 6 }), [1, 2]);
		expect(g.players[0]?.position).toBe(9);
		expect(g.lastMove?.warpedFrom).toBeNull();
	});
	it("passing through the Black Hole has no effect", () => {
		const g = rollDiceAndMove(withPlayer(createGame(2), { position: 13 }), [1, 2]);
		expect(g.players[0]?.position).toBe(16);
		expect(g.players[0]?.inBlackHole).toBe(false);
	});
	it("rejects invalid dice and double rolls", () => {
		expect(() => rollDiceAndMove(createGame(2), [0, 3])).toThrow(RangeError);
		expect(() => rollDiceAndMove(createGame(2), [3, 7])).toThrow(RangeError);
		const rolled = rollDiceAndMove(createGame(2), [1, 2]);
		expect(() => rollDiceAndMove(rolled, [1, 2])).toThrow();
		expect(() => endTurn(createGame(2))).toThrow();
	});
	it("uses injected rng when no dice given", () => {
		const g = rollDiceAndMove(createGame(2), undefined, () => 0.5);
		expect(g.lastRoll).toEqual([4, 4]);
		expect(g.players[0]?.position).toBe(8);
	});
	it("does not mutate the input state", () => {
		const frozen = deepFreeze(createGame(2));
		const next = rollDiceAndMove(frozen, [1, 2]);
		expect(frozen.players[0]?.position).toBe(0);
		expect(next.players[0]?.position).toBe(3);
	});
});

describe("Black Hole", () => {
	const trapped = () => rollDiceAndMove(withPlayer(createGame(2), { position: 11 }), [1, 2]);
	it("traps on landing at 14", () => {
		const g = trapped();
		expect(g.players[0]).toMatchObject({ position: 14, inBlackHole: true, blackHoleTurns: 0 });
	});
	it("non-doubles stay and count failures 1, 2", () => {
		const stay1 = rollDiceAndMove(
			withPlayer(createGame(2), { position: 14, inBlackHole: true }),
			[1, 2],
		);
		expect(stay1.players[0]).toMatchObject({ position: 14, inBlackHole: true, blackHoleTurns: 1 });
		expect(stay1.lastMove?.path).toEqual([14]);
		const afterOpponent = endTurn(rollDiceAndMove(endTurn(stay1), [1, 2]));
		const stay2 = rollDiceAndMove(afterOpponent, [2, 3]);
		expect(stay2.players[0]).toMatchObject({ position: 14, inBlackHole: true, blackHoleTurns: 2 });
	});
	it("doubles escape and move with landing resolution", () => {
		const g = rollDiceAndMove(endTurn(trapped()), [1, 2]); // opponent filler is wrong player; reset below
		void g;
		let s = trapped();
		s = endTurn(s);
		s = endTurn(rollDiceAndMove(s, [1, 2])); // opponent turn
		const escaped = rollDiceAndMove(s, [3, 3]);
		expect(escaped.players[0]).toMatchObject({ position: 20, inBlackHole: false });
		expect(escaped.lastMove).toMatchObject({ escaped: true, trapped: true });
	});
	it("trapped doubles escape and move the full roll (no Earth grant from 14)", () => {
		const s = rollDiceAndMove(
			withPlayer(createGame(2), { position: 14, inBlackHole: true, blackHoleTurns: 1 }),
			[6, 6],
		);
		expect(s.players[0]).toMatchObject({ position: 26, inBlackHole: false, credits: 1500 });
		expect(s.lastMove?.escaped).toBe(true);
	});
	it("3rd failure auto-pays 50 and releases without moving", () => {
		const s = rollDiceAndMove(
			withPlayer(createGame(2), { position: 14, inBlackHole: true, blackHoleTurns: 2 }),
			[1, 2],
		);
		expect(s.players[0]).toMatchObject({ position: 14, inBlackHole: false, credits: 1450 });
		expect(s.lastMove?.autoPaid).toBe(true);
		expect(s.hasRolled).toBe(true);
	});
	it("3rd failure with <50 CR still releases at 0", () => {
		const s = rollDiceAndMove(
			withPlayer(createGame(2), {
				position: 14,
				inBlackHole: true,
				blackHoleTurns: 2,
				credits: 30,
			}),
			[1, 2],
		);
		expect(s.players[0]).toMatchObject({ credits: 0, inBlackHole: false });
	});
	it("manual payBlackHoleFuel deducts 50, consumes turn", () => {
		const s = payBlackHoleFuel(withPlayer(createGame(2), { position: 14, inBlackHole: true }));
		expect(s.players[0]).toMatchObject({ credits: 1450, inBlackHole: false });
		expect(s.hasRolled).toBe(true);
	});
	it("manual pay is a no-op when not trapped, broke, or already rolled", () => {
		const fresh = createGame(2);
		expect(payBlackHoleFuel(fresh)).toBe(fresh);
		const broke = withPlayer(createGame(2), { position: 14, inBlackHole: true, credits: 40 });
		expect(payBlackHoleFuel(broke)).toBe(broke);
		const rolled = trapped(); // hasRolled === true
		expect(payBlackHoleFuel(rolled)).toBe(rolled);
	});
});

function endTurnAfterRoll(state: GameState, dice: readonly [number, number]): GameState {
	return endTurn(rollDiceAndMove(state, dice));
}
