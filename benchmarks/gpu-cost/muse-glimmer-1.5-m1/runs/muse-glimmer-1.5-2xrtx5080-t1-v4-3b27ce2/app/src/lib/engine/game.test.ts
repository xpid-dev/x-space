import { describe, expect, it } from "vitest";
import { BOARD_SIZE, getSpace, SPACES } from "./board";
import {
	BLACK_HOLE_FUEL_COST,
	createGame,
	EARTH_GRANT,
	endTurn,
	payBlackHoleEscape,
	rollDiceAndMove,
	STARTING_CREDITS,
} from "./game";
import type { GameState } from "./types";

function at(
	state: GameState,
	index: number,
	patch: Partial<GameState["players"][number]>,
): GameState {
	return {
		...state,
		players: state.players.map((p, i) => (i === index ? { ...p, ...patch } : p)),
	};
}

function roll(state: GameState, dice: readonly [number, number]): GameState {
	return rollDiceAndMove(state, { dice });
}

describe("board data", () => {
	it("has 28 spaces with corners at 0/7/14/21 and The Moon at 27", () => {
		expect(SPACES).toHaveLength(28);
		expect(SPACES.map((s) => s.index)).toEqual(Array.from({ length: 28 }, (_, i) => i));
		expect(getSpace(0).kind).toBe("corner");
		expect(getSpace(7).kind).toBe("corner");
		expect(getSpace(14).kind).toBe("corner");
		expect(getSpace(21).kind).toBe("corner");
		expect(getSpace(27).name).toBe("The Moon");
		expect(getSpace(BOARD_SIZE + 3).name).toBe("Andromeda");
		expect(getSpace(-1).name).toBe("The Moon");
	});
	it("uses the 2-property/Galaxy/Card/2-property rhythm per side", () => {
		const kinds = SPACES.map((s) => s.kind);
		expect(kinds.slice(1, 7)).toEqual([
			"property",
			"property",
			"galaxy",
			"card",
			"property",
			"property",
		]);
		expect(kinds.slice(8, 14)).toEqual([
			"property",
			"property",
			"galaxy",
			"card",
			"property",
			"property",
		]);
	});
	it("has strictly increasing property prices ending at The Moon", () => {
		const prices: number[] = [];
		for (const s of SPACES) if (s.kind === "property") prices.push(s.price);
		expect(prices).toEqual([...prices].sort((a, b) => a - b));
		expect(Math.max(...prices)).toBe(500);
	});
});

describe("createGame", () => {
	it.each([2, 3, 4])("initializes %i players at Earth with starting credits", (n) => {
		const s = createGame(n);
		expect(s.players).toHaveLength(n);
		for (const p of s.players) {
			expect(p.position).toBe(0);
			expect(p.credits).toBe(STARTING_CREDITS);
			expect(p.inBlackHole).toBe(false);
		}
		expect(s.currentPlayerIndex).toBe(0);
		expect(s.hasRolled).toBe(false);
		expect(s.lastDice).toBeNull();
	});
	it("rejects invalid player counts", () => {
		expect(() => createGame(1)).toThrow(RangeError);
		expect(() => createGame(5)).toThrow(RangeError);
		expect(() => createGame(2.5)).toThrow(RangeError);
	});
	it("does not mutate input state on roll or endTurn", () => {
		const s0 = createGame(2);
		const s1 = roll(s0, [1, 2]);
		expect(s0.players[0]?.position).toBe(0);
		expect(s0.hasRolled).toBe(false);
		expect(s1.players[0]?.position).toBe(3);
		const s2 = endTurn(s1);
		expect(s1.currentPlayerIndex).toBe(0);
		expect(s2.currentPlayerIndex).toBe(1);
	});
});

describe("turn rotation", () => {
	it("rotates 2 players", () => {
		let s = createGame(2);
		s = endTurn(roll(s, [1, 1]));
		expect(s.currentPlayerIndex).toBe(1);
		s = endTurn(roll(s, [1, 1]));
		expect(s.currentPlayerIndex).toBe(0);
	});
	it("rotates 3 players", () => {
		let s = createGame(3);
		for (const expected of [1, 2, 0]) {
			s = endTurn(roll(s, [2, 3]));
			expect(s.currentPlayerIndex).toBe(expected);
		}
	});
	it("rotates 4 players", () => {
		let s = createGame(4);
		for (const expected of [1, 2, 3, 0]) {
			s = endTurn(roll(s, [2, 3]));
			expect(s.currentPlayerIndex).toBe(expected);
		}
	});
	it("throws on endTurn before rolling and double roll", () => {
		expect(() => endTurn(createGame(2))).toThrow();
		expect(() => roll(roll(createGame(2), [1, 2]), [1, 2])).toThrow();
	});
});

describe("movement and Earth grant", () => {
	it("moves (pos + roll) % 28", () => {
		expect(roll(createGame(2), [1, 2]).players[0]?.position).toBe(3);
	});
	it("wraps 26 + 4 to 2 and pays Earth once", () => {
		const s = at(createGame(2), 0, { position: 26 });
		const next = roll(s, [2, 2]);
		expect(next.players[0]?.position).toBe(2);
		expect(next.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
	});
	it("pays Earth on landing on 0", () => {
		const s = at(createGame(2), 0, { position: 26 });
		const next = roll(s, [2, 2]);
		expect(next.players[0]?.position).toBe(2);
		const landing = roll(at(createGame(2), 0, { position: 24 }), [3, 1]);
		expect(landing.players[0]?.position).toBe(0);
		expect(landing.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
	});
	it("does not pay Earth when not crossing", () => {
		expect(roll(createGame(2), [1, 2]).players[0]?.credits).toBe(STARTING_CREDITS);
	});
});

describe("wormholes", () => {
	it("warps Alpha 7 -> 21 without Earth payout", () => {
		const next = roll(createGame(2), [3, 4]);
		expect(next.players[0]?.position).toBe(21);
		expect(next.players[0]?.credits).toBe(STARTING_CREDITS);
		const ev = next.events.at(-1);
		expect(ev?.type === "roll" && ev.warpedFrom).toBe(7);
	});
	it("warps Beta 21 -> 7 and pays Earth once", () => {
		const s = at(createGame(2), 0, { position: 19 });
		const next = roll(s, [1, 1]);
		expect(next.players[0]?.position).toBe(7);
		expect(next.players[0]?.credits).toBe(STARTING_CREDITS + EARTH_GRANT);
	});
	it("never chains a warp (7 -> 21 stays at 21)", () => {
		expect(roll(at(createGame(2), 0, { position: 5 }), [1, 1]).players[0]?.position).toBe(21);
	});
	it("does not warp when passing through a wormhole", () => {
		expect(roll(at(createGame(2), 0, { position: 5 }), [2, 2]).players[0]?.position).toBe(9);
	});
});

describe("Black Hole", () => {
	const trapped = (): GameState =>
		at(createGame(2), 0, { position: 14, inBlackHole: true, blackHoleTurns: 0 });

	it("traps on landing on 14", () => {
		const next = roll(at(createGame(2), 0, { position: 12 }), [1, 1]);
		expect(next.players[0]?.inBlackHole).toBe(true);
		expect(next.players[0]?.blackHoleTurns).toBe(0);
		expect(next.players[0]?.position).toBe(14);
	});
	it("non-doubles increments counter and does not move", () => {
		const next = roll(trapped(), [1, 2]);
		expect(next.players[0]?.position).toBe(14);
		expect(next.players[0]?.blackHoleTurns).toBe(1);
		expect(next.players[0]?.inBlackHole).toBe(true);
	});
	it("doubles escape and move from 14", () => {
		const next = roll(trapped(), [2, 2]);
		expect(next.players[0]?.inBlackHole).toBe(false);
		expect(next.players[0]?.position).toBe(18);
		expect(next.players[0]?.blackHoleTurns).toBe(0);
	});
	it("doubles escape moves a full double from 14", () => {
		const next = roll(trapped(), [4, 4]);
		expect(next.players[0]?.position).toBe(22);
		const last = next.events.at(-1);
		expect(last?.type === "roll" && last.escapedByDoubles).toBe(true);
	});
	it("auto-pays on the third non-doubles turn and moves", () => {
		const s = at(trapped(), 0, { blackHoleTurns: 2 });
		const next = roll(s, [1, 2]);
		expect(next.players[0]?.credits).toBe(STARTING_CREDITS - BLACK_HOLE_FUEL_COST);
		expect(next.players[0]?.inBlackHole).toBe(false);
		expect(next.players[0]?.position).toBe(17);
	});
	it("third non-doubles unaffordable stays trapped without going negative", () => {
		const s = at(trapped(), 0, { blackHoleTurns: 2, credits: 40 });
		const next = roll(s, [1, 2]);
		expect(next.players[0]?.credits).toBe(40);
		expect(next.players[0]?.inBlackHole).toBe(true);
		expect(next.players[0]?.blackHoleTurns).toBe(3);
	});
	it("paid escape after a failed roll deducts and keeps hasRolled", () => {
		const s = roll(trapped(), [1, 2]);
		const next = payBlackHoleEscape(s);
		expect(next.players[0]?.credits).toBe(STARTING_CREDITS - BLACK_HOLE_FUEL_COST);
		expect(next.players[0]?.inBlackHole).toBe(false);
		expect(next.hasRolled).toBe(true);
		expect(endTurn(next).currentPlayerIndex).toBe(1);
	});
	it("paid escape rejects untrapped, unrolled, and unaffordable", () => {
		expect(() => payBlackHoleEscape(createGame(2))).toThrow();
		expect(() => payBlackHoleEscape(trapped())).toThrow();
		const poor = roll(at(trapped(), 0, { credits: 49 }), [1, 2]);
		expect(() => payBlackHoleEscape(poor)).toThrow();
		expect(poor.players[0]?.credits).toBe(49);
	});
});

describe("dice contract", () => {
	it("rejects out-of-range dice", () => {
		expect(() => roll(createGame(2), [0, 3] as never)).toThrow(RangeError);
		expect(() => roll(createGame(2), [7, 1] as never)).toThrow(RangeError);
		expect(() => roll(createGame(2), [1.5, 2] as never)).toThrow(RangeError);
	});
	it("dice take precedence over rng", () => {
		const next = rollDiceAndMove(createGame(2), {
			dice: [1, 2],
			rng: () => {
				throw new Error("rng must not be called");
			},
		});
		expect(next.players[0]?.position).toBe(3);
	});
	it("validates rng output and maps [0,1) to 1..6", () => {
		const seq = [0, 0.999];
		let i = 0;
		const next = rollDiceAndMove(createGame(2), { rng: () => seq[i++] ?? 0 });
		expect(next.lastDice).toEqual([1, 6]);
		expect(() => rollDiceAndMove(createGame(2), { rng: () => 1 })).toThrow(RangeError);
		expect(() => rollDiceAndMove(createGame(2), { rng: () => -0.1 })).toThrow(RangeError);
		expect(() => rollDiceAndMove(createGame(2), { rng: () => Number.NaN })).toThrow(RangeError);
	});
	it("requires dice or rng", () => {
		expect(() => rollDiceAndMove(createGame(2))).toThrow();
	});
});
