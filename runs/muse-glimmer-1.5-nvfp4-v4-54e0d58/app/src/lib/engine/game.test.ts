import { describe, expect, it } from "vitest";
import { BOARD, getSpace } from "./board";
import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from "./game";
import type { GameState, Player } from "./types";

/** rng yielding dice faces in order: face f -> (f - 0.5) / 6. */
function diceRng(faces: number[]): () => number {
	let i = 0;
	return () => {
		const face = faces[i % faces.length];
		i += 1;
		return (face - 0.5) / 6;
	};
}

function atPosition(state: GameState, position: number, patch: Partial<Player> = {}): GameState {
	const players = state.players.map((p, i) =>
		i === state.currentPlayerIndex ? { ...p, position, ...patch } : p,
	);
	return { ...state, players };
}

const current = (s: GameState) => s.players[s.currentPlayerIndex];

describe("board", () => {
	it("has 28 spaces with corners at 0/7/14/21 and Moon at 27", () => {
		expect(BOARD).toHaveLength(28);
		expect(getSpace(0).name).toBe("Earth");
		expect(getSpace(7).name).toBe("Wormhole Alpha");
		expect(getSpace(14).name).toBe("Black Hole");
		expect(getSpace(21).name).toBe("Wormhole Beta");
		expect(getSpace(27).name).toBe("The Moon");
		expect(getSpace(3).kind).toBe("galaxy");
		expect(getSpace(4).kind).toBe("card");
	});
	it("getSpace rejects non-integers and out-of-range indices", () => {
		expect(() => getSpace(-1)).toThrow();
		expect(() => getSpace(28)).toThrow();
		expect(() => getSpace(1.5)).toThrow();
		expect(() => getSpace(Number.NaN)).toThrow();
	});
});

describe("createGame", () => {
	it.each([2, 3, 4] as const)("%i players start at 0 with starting credits", (n) => {
		const s = createGame(n);
		expect(s.players).toHaveLength(n);
		for (const p of s.players) {
			expect(p.position).toBe(0);
			expect(p.credits).toBe(1500);
			expect(p.inBlackHole).toBe(false);
		}
		expect(s.currentPlayerIndex).toBe(0);
		expect(s.hasRolled).toBe(false);
	});
	it("rejects invalid counts", () => {
		expect(() => createGame(1 as 2)).toThrow();
		expect(() => createGame(5 as 2)).toThrow();
	});
});

describe("turn rotation", () => {
	it.each([2, 3, 4] as const)("%i players rotate and wrap", (n) => {
		let s = createGame(n);
		for (let i = 1; i <= n; i += 1) {
			s = endTurn(s);
			expect(s.currentPlayerIndex).toBe(i % n);
			expect(s.hasRolled).toBe(false);
			expect(s.lastRoll).toBeNull();
		}
	});
	it("endTurn before a roll is allowed and advances", () => {
		expect(endTurn(createGame(2)).currentPlayerIndex).toBe(1);
	});
	it("a second roll in one turn throws", () => {
		const s = rollDiceAndMove(createGame(2), diceRng([1, 1]));
		expect(() => rollDiceAndMove(s, diceRng([1, 1]))).toThrow();
	});
});

describe("movement and Earth payout", () => {
	it("moves by the dice sum", () => {
		const s = rollDiceAndMove(createGame(2), diceRng([2, 1]));
		expect(current(s).position).toBe(3);
		expect(s.lastRoll).toEqual([2, 1]);
	});
	it("wraps 26 -> 2 with +200", () => {
		const s = rollDiceAndMove(atPosition(createGame(2), 26), diceRng([2, 2]));
		expect(current(s).position).toBe(2);
		expect(current(s).credits).toBe(1700);
	});
	it("landing exactly on Earth pays +200 once", () => {
		const s = rollDiceAndMove(atPosition(createGame(2), 25), diceRng([2, 1]));
		expect(current(s).position).toBe(0);
		expect(current(s).credits).toBe(1700);
	});
	it("passing through Black Hole without landing does not trap", () => {
		const s = rollDiceAndMove(atPosition(createGame(2), 12), diceRng([3, 2]));
		expect(current(s).position).toBe(17);
		expect(current(s).inBlackHole).toBe(false);
	});
	it("does not mutate the input state", () => {
		const before = createGame(2);
		const after = rollDiceAndMove(before, diceRng([2, 1]));
		expect(before.players[0]?.position).toBe(0);
		expect(after).not.toBe(before);
	});
});

describe("wormholes", () => {
	it("Alpha 7 warps to 21 with no payout", () => {
		const s = rollDiceAndMove(atPosition(createGame(2), 5), diceRng([1, 1]));
		expect(current(s).position).toBe(21);
		expect(current(s).credits).toBe(1500);
	});
	it("Beta 21 warps to 7 with +200", () => {
		const s = rollDiceAndMove(atPosition(createGame(2), 19), diceRng([1, 1]));
		expect(current(s).position).toBe(7);
		expect(current(s).credits).toBe(1700);
	});
});

describe("Black Hole", () => {
	const trapped = () => atPosition(createGame(2), 14, { inBlackHole: true, blackHoleTurns: 0 });

	it("landing on 14 traps with blackHoleTurns 0", () => {
		const s = rollDiceAndMove(atPosition(createGame(2), 12), diceRng([1, 1]));
		expect(current(s).position).toBe(14);
		expect(current(s).inBlackHole).toBe(true);
		expect(current(s).blackHoleTurns).toBe(0);
	});

	it("non-doubles stay trapped and increment the counter", () => {
		const s = rollDiceAndMove(trapped(), diceRng([1, 2]));
		expect(current(s).position).toBe(14);
		expect(current(s).inBlackHole).toBe(true);
		expect(current(s).blackHoleTurns).toBe(1);
	});

	it("doubles escape and move", () => {
		const s = rollDiceAndMove(trapped(), diceRng([3, 3]));
		expect(current(s).position).toBe(20);
		expect(current(s).inBlackHole).toBe(false);
		expect(current(s).credits).toBe(1500);
	});

	it("third attempt auto-pays 50 fuel and moves", () => {
		const s = rollDiceAndMove(
			atPosition(createGame(2), 14, { inBlackHole: true, blackHoleTurns: 2 }),
			diceRng([1, 2]),
		);
		expect(current(s).position).toBe(17);
		expect(current(s).inBlackHole).toBe(false);
		expect(current(s).credits).toBe(1450);
	});

	it("third attempt without funds stays trapped and increments", () => {
		const s = rollDiceAndMove(
			atPosition(createGame(2), 14, { inBlackHole: true, blackHoleTurns: 2, credits: 40 }),
			diceRng([1, 2]),
		);
		expect(current(s).position).toBe(14);
		expect(current(s).inBlackHole).toBe(true);
		expect(current(s).blackHoleTurns).toBe(3);
		expect(current(s).credits).toBe(40);
	});

	it("payBlackHoleEscape deducts 50, clears trap, no move, turn still playable", () => {
		const paid = payBlackHoleEscape(trapped());
		expect(current(paid).credits).toBe(1450);
		expect(current(paid).inBlackHole).toBe(false);
		expect(current(paid).position).toBe(14);
		expect(paid.hasRolled).toBe(false);
		expect(current(rollDiceAndMove(paid, diceRng([1, 1]))).position).toBe(16);
	});

	it("payBlackHoleEscape throws when not trapped or unaffordable", () => {
		expect(() => payBlackHoleEscape(createGame(2))).toThrow();
		expect(() =>
			payBlackHoleEscape(atPosition(createGame(2), 14, { inBlackHole: true, credits: 10 })),
		).toThrow();
	});
});
