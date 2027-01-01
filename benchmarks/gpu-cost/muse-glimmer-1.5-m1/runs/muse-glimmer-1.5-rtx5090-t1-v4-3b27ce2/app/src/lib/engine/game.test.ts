import { describe, expect, it } from "vitest";
import { SPACES, spaceAt } from "./board";
import { createGame, endTurn, payBlackHoleFuel, rollDiceAndMove } from "./game";
import type { GameState } from "./types";

/** RNG returning [0,1) floats that dieFrom() maps to the given faces. */
function rngFor(...faces: number[]): () => number {
	let i = 0;
	return () => {
		const face = faces[Math.min(i++, faces.length - 1)];
		return ((face ?? 1) - 1 + 0.5) / 6;
	};
}

function place(state: GameState, pos: number, credits = 1500): GameState {
	return {
		...state,
		players: state.players.map((p, i) => (i === 0 ? { ...p, position: pos, credits } : p)),
	};
}

function trap(state: GameState): GameState {
	const s = place(state, 14);
	return {
		...s,
		players: s.players.map((p, i) =>
			i === 0 ? { ...p, inBlackHole: true, blackHoleTurns: 0 } : p,
		),
	};
}

describe("board invariants", () => {
	it("has 28 unique spaces in ring order", () => {
		expect(SPACES).toHaveLength(28);
		const indices = SPACES.map((s) => s.index);
		expect(indices.filter((n, i) => indices.indexOf(n) !== i)).toEqual([]);
		for (let i = 0; i < SPACES.length; i++) {
			expect(SPACES[i]?.index).toBe(i);
		}
	});

	it("places corners at 0/7/14/21 and The Moon at 27", () => {
		expect(spaceAt(0)).toMatchObject({ kind: "earth", name: "Earth" });
		expect(spaceAt(7)).toMatchObject({ kind: "wormhole-alpha", name: "Wormhole Alpha" });
		expect(spaceAt(14)).toMatchObject({ kind: "black-hole", name: "Black Hole" });
		expect(spaceAt(21)).toMatchObject({ kind: "wormhole-beta", name: "Wormhole Beta" });
		expect(spaceAt(27)).toMatchObject({ kind: "property", name: "The Moon" });
	});

	it("follows the per-side rhythm: corner, 2 props, galaxy, card, 2 props", () => {
		for (const start of [0, 7, 14, 21]) {
			expect(["earth", "wormhole-alpha", "black-hole", "wormhole-beta"]).toContain(
				SPACES[start]?.kind,
			);
			expect(SPACES[start + 1]?.kind).toBe("property");
			expect(SPACES[start + 2]?.kind).toBe("property");
			expect(SPACES[start + 3]?.kind).toBe("galaxy");
			expect(SPACES[start + 4]?.kind).toBe("card");
			expect(SPACES[start + 5]?.kind).toBe("property");
			expect(SPACES[start + 6]?.kind).toBe("property");
		}
	});

	it("alternates anomaly/subspace cards at 4/11/18/25", () => {
		expect(SPACES[4]).toMatchObject({ cardKind: "anomaly" });
		expect(SPACES[11]).toMatchObject({ cardKind: "subspace" });
		expect(SPACES[18]).toMatchObject({ cardKind: "anomaly" });
		expect(SPACES[25]).toMatchObject({ cardKind: "subspace" });
	});
});

describe("createGame", () => {
	it.each([2, 3, 4] as const)("creates %i players at Earth with 1500 CR", (n) => {
		const g = createGame(n);
		expect(g.players).toHaveLength(n);
		expect(g.players.every((p) => p.position === 0 && p.credits === 1500)).toBe(true);
		expect(g.players.map((p) => p.id)).toEqual([0, 1, 2, 3].slice(0, n));
		expect(g.currentPlayerIndex).toBe(0);
		expect(g.rolledThisTurn).toBe(false);
	});

	it("throws for invalid player counts", () => {
		for (const bad of [0, 1, 5, 6]) {
			expect(() => createGame(bad as 2)).toThrow(RangeError);
		}
	});
});

describe("turn rotation", () => {
	it.each([2, 3, 4] as const)("rotates through %i players via endTurn", (n) => {
		let g = createGame(n);
		for (let i = 0; i < n; i++) {
			expect(g.currentPlayerIndex).toBe(i);
			g = endTurn(g);
		}
		expect(g.currentPlayerIndex).toBe(0);
		expect(g.rolledThisTurn).toBe(false);
	});

	it("clears rolledThisTurn on endTurn", () => {
		const r = rollDiceAndMove(createGame(2), rngFor(1, 2));
		expect(r.state.rolledThisTurn).toBe(true);
		expect(endTurn(r.state).rolledThisTurn).toBe(false);
	});

	it("throws on a second roll in the same turn", () => {
		const r = rollDiceAndMove(createGame(2), rngFor(1, 2));
		expect(() => rollDiceAndMove(r.state, rngFor(1, 1))).toThrow();
	});
});

describe("movement & Earth grant", () => {
	it("moves clockwise and reports the stepped path", () => {
		const r = rollDiceAndMove(createGame(2), rngFor(2, 3));
		expect(r.dice).toEqual([2, 3]);
		expect(r.state.players[0]?.position).toBe(5);
		expect(r.path).toEqual([1, 2, 3, 4, 5]);
		expect(r.state.players[0]?.credits).toBe(1500);
	});

	it("wraps 26 -> 2 and awards +200 passing Earth", () => {
		const r = rollDiceAndMove(place(createGame(2), 26), rngFor(2, 2));
		expect(r.state.players[0]?.position).toBe(2);
		expect(r.path).toEqual([27, 0, 1, 2]);
		expect(r.state.players[0]?.credits).toBe(1700);
		expect(r.events).toContainEqual({ type: "earth-grant", playerId: 0, amount: 200 });
	});

	it("awards +200 landing exactly on Earth", () => {
		const r = rollDiceAndMove(place(createGame(2), 25), rngFor(1, 2));
		expect(r.state.players[0]?.position).toBe(0);
		expect(r.state.players[0]?.credits).toBe(1700);
	});

	it("does not award Earth without crossing 27->0", () => {
		const r = rollDiceAndMove(place(createGame(2), 0), rngFor(6, 6));
		expect(r.state.players[0]?.position).toBe(12);
		expect(r.state.players[0]?.credits).toBe(1500);
	});

	it("landing on a galaxy or card is a no-op", () => {
		const g = rollDiceAndMove(place(createGame(2), 0), rngFor(1, 2));
		expect(g.state.players[0]?.position).toBe(3);
		expect(g.state.players[0]?.credits).toBe(1500);
	});

	it("is immutable: the input state is untouched", () => {
		const before = createGame(2);
		rollDiceAndMove(before, rngFor(3, 4));
		expect(before.players[0]?.position).toBe(0);
		expect(before.rolledThisTurn).toBe(false);
	});
});

describe("wormholes", () => {
	it("warps 7 -> 21 as a single jump segment with +200", () => {
		const r = rollDiceAndMove(place(createGame(2), 5), rngFor(1, 1));
		expect(r.state.players[0]?.position).toBe(21);
		expect(r.path).toEqual([6, 7, 21]);
		expect(r.state.players[0]?.credits).toBe(1700);
		expect(r.events).toContainEqual({ type: "warp", playerId: 0, from: 7, to: 21 });
	});

	it("warps 21 -> 7 with +200", () => {
		const r = rollDiceAndMove(place(createGame(2), 19), rngFor(1, 1));
		expect(r.state.players[0]?.position).toBe(7);
		expect(r.path).toEqual([20, 21, 7]);
		expect(r.state.players[0]?.credits).toBe(1700);
		expect(r.events).toContainEqual({ type: "warp", playerId: 0, from: 21, to: 7 });
	});

	it("never rests on a wormhole", () => {
		expect(rollDiceAndMove(place(createGame(2), 5), rngFor(1, 1)).state.players[0]?.position).toBe(
			21,
		);
		expect(rollDiceAndMove(place(createGame(2), 19), rngFor(1, 1)).state.players[0]?.position).toBe(
			7,
		);
	});
});

describe("black hole", () => {
	it("traps on landing at 14", () => {
		const r = rollDiceAndMove(place(createGame(2), 12), rngFor(1, 1));
		expect(r.state.players[0]?.position).toBe(14);
		expect(r.state.players[0]?.inBlackHole).toBe(true);
		expect(r.state.players[0]?.blackHoleTurns).toBe(0);
		expect(r.events).toContainEqual({ type: "trapped", playerId: 0 });
	});

	it("doubles escape and move", () => {
		const r = rollDiceAndMove(trap(createGame(2)), rngFor(3, 3));
		expect(r.state.players[0]?.inBlackHole).toBe(false);
		expect(r.state.players[0]?.position).toBe(20);
		expect(r.path).toEqual([15, 16, 17, 18, 19, 20]);
	});

	it("non-doubles stay trapped and increment turns", () => {
		const r = rollDiceAndMove(trap(createGame(2)), rngFor(1, 2));
		expect(r.state.players[0]?.inBlackHole).toBe(true);
		expect(r.state.players[0]?.position).toBe(14);
		expect(r.state.players[0]?.blackHoleTurns).toBe(1);
		expect(r.path).toEqual([]);
	});

	it("auto-pays 50 CR and moves on the 3rd trapped roll", () => {
		let g = trap(createGame(2));
		g = rollDiceAndMove(g, rngFor(1, 2)).state; // turn 1
		g = endTurn(g);
		g = rollDiceAndMove(endTurn(g), rngFor(1, 2)).state; // turn 2 (player 0 again via rotation)
		// player 0's second trapped roll above was via endTurn chain; set turns=2 directly for the 3rd
		const third: GameState = {
			...g,
			currentPlayerIndex: 0,
			rolledThisTurn: false,
			players: g.players.map((p, i) => (i === 0 ? { ...p, blackHoleTurns: 2 } : p)),
		};
		const r = rollDiceAndMove(third, rngFor(1, 2));
		expect(r.state.players[0]?.inBlackHole).toBe(false);
		expect(r.state.players[0]?.position).toBe(17);
		expect(r.state.players[0]?.credits).toBe(1450);
		expect(r.events).toContainEqual({ type: "auto-paid", playerId: 0, amount: 50 });
	});

	it("stays trapped when fuel is unaffordable on the 3rd roll", () => {
		const g: GameState = {
			...trap(createGame(2)),
			players: trap(createGame(2)).players.map((p, i) =>
				i === 0 ? { ...p, blackHoleTurns: 2, credits: 40 } : p,
			),
		};
		const r = rollDiceAndMove(g, rngFor(1, 2));
		expect(r.state.players[0]?.inBlackHole).toBe(true);
		expect(r.state.players[0]?.credits).toBe(40);
	});

	it("doubles take precedence over auto-pay on the 3rd roll", () => {
		const g: GameState = {
			...trap(createGame(2)),
			players: trap(createGame(2)).players.map((p, i) =>
				i === 0 ? { ...p, blackHoleTurns: 2 } : p,
			),
		};
		const r = rollDiceAndMove(g, rngFor(2, 2));
		expect(r.state.players[0]?.inBlackHole).toBe(false);
		expect(r.state.players[0]?.credits).toBe(1500);
	});

	it("payBlackHoleFuel escapes pre-roll for 50 CR without moving", () => {
		const g = payBlackHoleFuel(trap(createGame(2)));
		expect(g.players[0]?.inBlackHole).toBe(false);
		expect(g.players[0]?.position).toBe(14);
		expect(g.players[0]?.credits).toBe(1450);
		expect(g.rolledThisTurn).toBe(false);
	});

	it("payBlackHoleFuel is a no-op when not trapped, rolled, or broke", () => {
		const free = createGame(2);
		expect(payBlackHoleFuel(free)).toBe(free);
		const rolled = rollDiceAndMove(trap(createGame(2)), rngFor(1, 2)).state;
		expect(payBlackHoleFuel(rolled).players[0]?.inBlackHole).toBe(true);
		const broke: GameState = {
			...trap(createGame(2)),
			players: trap(createGame(2)).players.map((p, i) => (i === 0 ? { ...p, credits: 49 } : p)),
		};
		expect(payBlackHoleFuel(broke).players[0]?.inBlackHole).toBe(true);
	});

	it("escape move steps from 14 without re-trapping", () => {
		const r = rollDiceAndMove(trap(createGame(2)), rngFor(4, 4));
		expect(r.state.players[0]?.position).toBe(22);
		expect(r.state.players[0]?.inBlackHole).toBe(false);
	});
});
