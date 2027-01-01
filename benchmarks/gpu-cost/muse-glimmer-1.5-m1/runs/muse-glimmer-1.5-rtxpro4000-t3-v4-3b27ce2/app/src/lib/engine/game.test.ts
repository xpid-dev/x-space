import { describe, expect, it } from "vitest";
import { BOARD } from "./board";
import {
	BLACK_HOLE_FUEL,
	createGame,
	EARTH_GRANT,
	endTurn,
	payBlackHoleEscape,
	rollDiceAndMove,
	STARTING_CREDITS,
} from "./game";
import type { GameState, Player } from "./types";

function withPlayer(state: GameState, patch: Partial<Player>): GameState {
	return {
		...state,
		players: state.players.map((p) =>
			p.id === state.players[state.currentPlayerIndex]?.id ? { ...p, ...patch } : { ...p },
		),
	};
}

describe("BOARD invariants", () => {
	it("has 28 spaces with unique sequential indices", () => {
		expect(BOARD).toHaveLength(28);
		expect(BOARD.map((s) => s.index)).toEqual(Array.from({ length: 28 }, (_, i) => i));
	});
	it("places corners at 0, 7, 14, 21 and The Moon at 27 as a property", () => {
		expect(BOARD[0]).toMatchObject({ kind: "corner", corner: "earth", name: "Earth" });
		expect(BOARD[7]).toMatchObject({ kind: "corner", corner: "wormhole-alpha" });
		expect(BOARD[14]).toMatchObject({ kind: "corner", corner: "black-hole" });
		expect(BOARD[21]).toMatchObject({ kind: "corner", corner: "wormhole-beta" });
		expect(BOARD[27]).toMatchObject({ kind: "property", name: "The Moon", sector: "home-orbit" });
	});
	it("has 16 priced properties in 8 pairs, 4 galaxies, 2 anomaly + 2 subspace", () => {
		const props = BOARD.filter(
			(s): s is Extract<typeof s, { kind: "property" }> => s.kind === "property",
		);
		const galaxies = BOARD.filter((s) => s.kind === "galaxy");
		const anomalies = BOARD.filter((s) => s.kind === "card" && s.deck === "anomaly");
		const subspace = BOARD.filter((s) => s.kind === "card" && s.deck === "subspace");
		expect(props).toHaveLength(16);
		expect(galaxies).toHaveLength(4);
		expect(anomalies).toHaveLength(2);
		expect(subspace).toHaveLength(2);
		for (const p of props) {
			expect(p.price).toBeGreaterThan(0);
			expect(p.rentTiers).toHaveLength(5);
		}
		expect(new Set(props.map((p) => p.sector)).size).toBe(8);
	});
});

describe("createGame", () => {
	it.each([2, 3, 4])("creates %i players at Earth with starting credits", (n) => {
		const s = createGame(n as 2 | 3 | 4);
		expect(s.players).toHaveLength(n);
		expect(s.currentPlayerIndex).toBe(0);
		for (const p of s.players) {
			expect(p.position).toBe(0);
			expect(p.credits).toBe(STARTING_CREDITS);
			expect(p.inBlackHole).toBe(false);
		}
	});
	it("rejects invalid player counts", () => {
		for (const n of [0, 1, 5, -1, 2.5]) {
			expect(() => createGame(n as 2 | 3 | 4)).toThrow(RangeError);
		}
	});
});

describe("turn rotation", () => {
	it("rotates 2, 3 and 4 players and wraps", () => {
		for (const n of [2, 3, 4] as const) {
			let s = createGame(n);
			for (let i = 1; i <= n; i += 1) {
				s = endTurn(s);
				expect(s.currentPlayerIndex).toBe(i % n);
			}
		}
	});
	it("roll does not auto-advance the turn", () => {
		const r = rollDiceAndMove(createGame(2), [1, 1]);
		expect(r.state.currentPlayerIndex).toBe(0);
	});
});

describe("movement & Earth grant", () => {
	it("advances by the dice total, immutably", () => {
		const before = createGame(2);
		const snapshot = structuredClone(before);
		const r = rollDiceAndMove(before, [3, 3]);
		expect(r.to).toBe(6);
		expect(r.steps).toEqual([1, 2, 3, 4, 5, 6]);
		expect(before).toEqual(snapshot);
	});
	it("wraps 26 -> 2 and awards +200 exactly once", () => {
		const s = withPlayer(createGame(2), { position: 25 });
		const r = rollDiceAndMove(s, [2, 3]);
		expect(r.steps).toEqual([26, 27, 0, 1, 2]);
		expect(r.to).toBe(2);
		expect(r.passedEarth).toBe(true);
		expect(r.state.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
	});
	it("awards +200 when landing on Earth", () => {
		const r = rollDiceAndMove(withPlayer(createGame(2), { position: 26 }), [1, 1]);
		expect(r.to).toBe(0);
		expect(r.state.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
	});
	it("does not award for starting on Earth or passing Black Hole", () => {
		const r = rollDiceAndMove(createGame(2), [1, 2]);
		expect(r.to).toBe(3);
		expect(r.state.players[0]?.credits).toBe(STARTING_CREDITS);
		const r2 = rollDiceAndMove(withPlayer(createGame(2), { position: 12 }), [1, 1]);
		expect(r2.to).toBe(14);
		expect(r2.state.players[0]?.credits).toBe(STARTING_CREDITS);
	});
	it("rejects invalid dice", () => {
		for (const d of [
			[0, 3],
			[7, 1],
			[1.5, 2],
		] as const) {
			expect(() => rollDiceAndMove(createGame(2), d)).toThrow(RangeError);
		}
	});
	it("uses injected rng when dice are omitted", () => {
		const r = rollDiceAndMove(createGame(2), undefined, () => 0.5);
		expect(r.dice).toEqual([4, 4]);
	});
});

describe("wormholes", () => {
	it("Alpha 7 -> 21, single warp, no Earth grant", () => {
		const r = rollDiceAndMove(withPlayer(createGame(2), { position: 5 }), [1, 1]);
		expect(r.warped).toBe(true);
		expect(r.warpFrom).toBe(7);
		expect(r.warpTo).toBe(21);
		expect(r.to).toBe(21);
		expect(r.passedEarth).toBe(false);
		expect(r.state.players[0]?.credits).toBe(STARTING_CREDITS);
	});
	it("Beta 21 -> 7 passes Earth for +200 and does not chain", () => {
		const r = rollDiceAndMove(withPlayer(createGame(2), { position: 19 }), [1, 1]);
		expect(r.warped).toBe(true);
		expect(r.to).toBe(7);
		expect(r.passedEarth).toBe(true);
		expect(r.state.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
	});
	it("passing through a wormhole without landing does not warp", () => {
		const r = rollDiceAndMove(withPlayer(createGame(2), { position: 6 }), [2, 1]);
		expect(r.warped).toBe(false);
		expect(r.to).toBe(9);
	});
});

describe("Black Hole", () => {
	function trapped(credits = STARTING_CREDITS): GameState {
		return withPlayer(createGame(2), {
			position: 14,
			credits,
			inBlackHole: true,
			blackHoleTurns: 0,
		});
	}
	it("landing on 14 traps with turns reset", () => {
		const r = rollDiceAndMove(withPlayer(createGame(2), { position: 12 }), [1, 1]);
		expect(r.to).toBe(14);
		expect(r.trapped).toBe(true);
		expect(r.state.players[0]).toMatchObject({ inBlackHole: true, blackHoleTurns: 0 });
	});
	it("non-doubles trapped roll does not move and increments turns", () => {
		const r = rollDiceAndMove(trapped(), [1, 2]);
		expect(r.moved).toBe(false);
		expect(r.stillTrapped).toBe(true);
		expect(r.state.players[0]).toMatchObject({ position: 14, blackHoleTurns: 1 });
	});
	it("doubles escape and move", () => {
		const r = rollDiceAndMove(trapped(), [2, 2]);
		expect(r.escapedByDoubles).toBe(true);
		expect(r.to).toBe(18);
		expect(r.state.players[0]).toMatchObject({ inBlackHole: false, blackHoleTurns: 0 });
	});
	it("paid escape deducts 50, frees, does not move or advance", () => {
		const r = payBlackHoleEscape(trapped(300));
		expect(r.paid).toBe(true);
		expect(r.state.players[0]).toMatchObject({
			credits: 250,
			inBlackHole: false,
			position: 14,
		});
		expect(r.state.currentPlayerIndex).toBe(0);
	});
	it("paid escape is rejected when not trapped or unaffordable, state unchanged", () => {
		const free = createGame(2);
		expect(payBlackHoleEscape(free)).toEqual({ state: free, paid: false });
		const poor = trapped(BLACK_HOLE_FUEL - 1);
		const r = payBlackHoleEscape(poor);
		expect(r.paid).toBe(false);
		expect(r.state).toBe(poor);
	});
	it("3rd failed roll auto-pays and moves", () => {
		const s = withPlayer(trapped(200), { blackHoleTurns: 2 });
		const r = rollDiceAndMove(s, [1, 2]);
		expect(r.autoPaid).toBe(true);
		expect(r.moved).toBe(true);
		expect(r.to).toBe(17);
		expect(r.state.players[0]?.credits).toBe(150);
	});
	it("3rd failed roll unaffordable stays trapped, capped at 3, retried next turn", () => {
		const s = withPlayer(trapped(BLACK_HOLE_FUEL - 1), { blackHoleTurns: 2 });
		const r = rollDiceAndMove(s, [1, 2]);
		expect(r.autoPaid).toBe(false);
		expect(r.state.players[0]).toMatchObject({ blackHoleTurns: 3, inBlackHole: true });
		const again = rollDiceAndMove(withPlayer(r.state, { credits: 100 }), [1, 2]);
		expect(again.autoPaid).toBe(true);
	});
	it("credits never go negative through the engine", () => {
		const r = rollDiceAndMove(trapped(10), [1, 2]);
		expect(r.state.players[0]?.credits).toBe(10);
	});
});
