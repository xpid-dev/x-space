/**
 * Deterministic, headless unit tests for the movement engine.
 * No sleeping, no randomness without an injected seed, no DOM.
 * Run with `npm test` (Vitest picks up every *.test.ts under src/).
 */

import { describe, expect, test } from "vitest";
import { BOARD, EARTH_GRANT, FUEL_ESCAPE_COST } from "./board";
import { declinePrompt } from "./economy";
import {
	createGame,
	currentPlayer,
	endTurn,
	payFuelEscape,
	rollDice,
	rollDiceAndMove,
} from "./game";
import type { GameState, PlayerCount } from "./types";

/** Build a 2-player fixture with p0 at `space` (optionally trapped / broke). */
function at(
	space: number,
	opts: { credits?: number; trapped?: boolean; trappedTurns?: number } = {},
): GameState {
	const s = createGame(2);
	const p = s.players[0];
	p.position = space;
	p.inBlackHole = opts.trapped ?? false;
	p.blackHoleTurns = opts.trappedTurns ?? 0;
	if (opts.credits !== undefined) p.credits = opts.credits;
	return s;
}

function play(
	state: GameState,
	dice: readonly [1 | 2 | 3 | 4 | 5 | 6, 1 | 2 | 3 | 4 | 5 | 6],
): GameState {
	return rollDiceAndMove(state, dice);
}

/* ---------------------------------- createGame ---------------------------------- */

describe("createGame", () => {
	test("starts 2, 3 and 4 player matches with everyone docked at Earth, flush with credits", () => {
		for (const count of [2, 3, 4] satisfies PlayerCount[]) {
			const s = createGame(count);
			expect(s.players).toHaveLength(count);
			expect(s.currentPlayerIndex).toBe(0);
			expect(s.phase).toBe("roll");
			for (const p of s.players) {
				expect(p.position).toBe(0);
				expect(p.credits).toBe(1500);
				expect(p.inBlackHole).toBe(false);
			}
		}
	});

	test("rejects player counts outside 2–4", () => {
		expect(() => createGame(1 as PlayerCount)).toThrow(RangeError);
		expect(() => createGame(5 as PlayerCount)).toThrow(RangeError);
	});

	test("turn rotation covers every player and wraps back to the first", () => {
		for (const count of [2, 3, 4] satisfies PlayerCount[]) {
			let s = createGame(count);
			const seen = [s.currentPlayerIndex];
			for (let turn = 0; turn < count; turn++) {
				s = endTurn(s);
				seen.push(s.currentPlayerIndex);
			}
			expect(seen).toEqual(Array.from({ length: count + 1 }, (_, i) => i % count));
		}
	});

	test("board is a data-driven ring of 28 unique, contiguous spaces", () => {
		expect(BOARD).toHaveLength(28);
		expect(BOARD.map((s) => s.index)).toEqual(Array.from({ length: 28 }, (_, i) => i));
		expect(BOARD.map((s) => s.name)).toContain("The Moon");
		for (const s of BOARD) {
			// every space lies on the perimeter ring: col 0/7 (edges) or row 0/7 (corners)
			expect(s.col === 0 || s.col === 7 || s.row === 0 || s.row === 7).toBe(true);
		}
	});
});

/* -------------------------------- movement & wrap -------------------------------- */

describe("movement & wrap-around", () => {
	test("advances clockwise by the dice sum", () => {
		const s = play(at(3), [2, 3]);
		expect(currentPlayer(s).position).toBe(8); // 3 + 5 → Ceres
		expect(s.dice).toEqual([2, 3]);
		expect(s.phase).toBe("action");
	});

	test("wraps around the ring: 26 → 2, banking the +200 ₡ Earth grant on the way past", () => {
		const s = play(at(26), [1, 3]); // 26 + 4 → past Earth → space 2 (Venus)
		const p0 = s.players[0];
		expect(p0.position).toBe(2);
		expect(p0.credits).toBe(1500 + EARTH_GRANT);
		expect(s.log.at(-1)?.text).toContain("Mission Grant +200 ₡");
	});

	test("landing exactly on Earth also banks the grant", () => {
		const s = play(at(26), [1, 1]); // 26 + 2 → lands on space 0
		const p0 = s.players[0];
		expect(p0.position).toBe(0);
		expect(p0.credits).toBe(1500 + EARTH_GRANT);
	});

	test("a full lap from 24 crosses Earth once and pays once", () => {
		const s = play(at(24), [4, 6]); // 24 + 10 → wraps to 6
		const p0 = s.players[0];
		expect(p0.position).toBe(6);
		expect(p0.credits).toBe(1500 + EARTH_GRANT);
	});

	test("rejects rolls outside the roll phase or outside 1–6 faces", () => {
		const acted = play(at(3), [2, 3]);
		expect(() => play(acted, [2, 3])).toThrow(RangeError);
		expect(() => play(at(3), [0, 3] as unknown as [1, 1])).toThrow(RangeError);
		expect(() => play(at(3), [7, 3] as unknown as [1, 1])).toThrow(RangeError);
	});
});

/* ----------------------------------- wormholes ----------------------------------- */

describe("wormhole warp", () => {
	test("landing on Wormhole Alpha (7) warps forward 14 spaces to Wormhole Beta (21) — and does not chain back", () => {
		const s = play(at(1), [3, 3]); // 1 + 6 → 7 → warp → 21
		const p0 = s.players[0];
		expect(p0.position).toBe(21); // chained warping would loop 7↔21 forever
		expect(p0.credits).toBe(1500); // no Earth on this leg
		expect(s.log.some((l) => l.text.includes("Warp Gate Alpha"))).toBe(true);
	});

	test("landing on Wormhole Beta (21) warps 14 spaces to Wormhole Alpha (7), past Earth for +200 ₡", () => {
		const s = play(at(15), [3, 3]); // 15 + 6 → 21 → warp → 7 (through Earth)
		const p0 = s.players[0];
		expect(p0.position).toBe(7);
		expect(p0.credits).toBe(1500 + EARTH_GRANT);
		expect(s.log.some((l) => l.text.includes("Warp Gate Beta"))).toBe(true);
		expect(s.log.some((l) => l.text.includes("Mission Grant +200 ₡"))).toBe(true);
	});
});

/* ---------------------------------- black hole ---------------------------------- */

describe("Black Hole (Event Horizon)", () => {
	test("a direct hit at 14 traps the ship (no move, trapped, attempt counter at 0)", () => {
		const s = play(at(9), [2, 3]); // 9 + 5 → straight into the Black Hole
		const p0 = s.players[0];
		expect(p0.position).toBe(14);
		expect(p0.inBlackHole).toBe(true);
		expect(p0.blackHoleTurns).toBe(0);
		expect(s.log.at(-1)?.text).toContain("Event Horizon");
	});

	test("merely passing space 14 does nothing", () => {
		const s = play(at(12), [1, 2]); // 12 + 3 → path 13, 14, 15 — passes the Black Hole, lands on Europa
		expect(s.players[0].position).toBe(15);
		expect(s.players[0].inBlackHole).toBe(false);
		expect(s.players[0].credits).toBe(1500);
	});

	test("rolling doubles frees the ship and it moves by the roll", () => {
		const s = play(at(14, { trapped: true }), [4, 4]); // doubles → escape, 14 + 8 → 22
		const p0 = s.players[0];
		expect(p0.inBlackHole).toBe(false);
		expect(p0.position).toBe(22);
	});

	test("paying the fuel fee (roll phase) frees the ship so its roll moves it normally", () => {
		const held = play(at(14, { trapped: true }), [1, 2]); // non-doubles drift attempt fails
		expect(held.players[0].inBlackHole).toBe(true);
		let s = endTurn(held);
		s = endTurn(s); // hand back to p0 (still held — attempt counter 1 of 3)
		expect(currentPlayer(s).inBlackHole).toBe(true);
		const paid = payFuelEscape(s);
		const p0 = paid.players[0];
		expect(p0.inBlackHole).toBe(false);
		expect(p0.credits).toBe(1500 - FUEL_ESCAPE_COST);
		const moved = play(paid, [2, 5]); // free again → 14 + 7 = 21 → warp → 7 past Earth
		expect(moved.players[0].position).toBe(7);
		expect(moved.players[0].credits).toBe(1500 - FUEL_ESCAPE_COST + EARTH_GRANT);
	});

	test("the third trapped turn auto-pays the burn and limps clear", () => {
		const s = play(at(14, { trapped: true, trappedTurns: 2 }), [3, 5]); // 3rd attempt
		const p0 = s.players[0];
		expect(p0.inBlackHole).toBe(false);
		expect(p0.credits).toBe(1500 - FUEL_ESCAPE_COST);
		expect(p0.position).toBe(22); // 14 + 8
	});

	test("an earlier failed drift attempt keeps the ship held and burns nothing", () => {
		const s = play(at(14, { trapped: true }), [3, 5]); // attempt 1 of 3
		const p0 = s.players[0];
		expect(p0.inBlackHole).toBe(true);
		expect(p0.blackHoleTurns).toBe(1);
		expect(p0.position).toBe(14);
		expect(p0.credits).toBe(1500);
	});
});

/* ------------------------------------ turn flow ----------------------------------- */

describe("turn flow & engine purity", () => {
	test("endTurn advances the active player and clears per-turn flags", () => {
		const rolled = declinePrompt(play(at(3), [2, 3])); // Ceres buy prompt answered first
		const passed = endTurn(rolled);
		expect(passed.currentPlayerIndex).toBe(1);
		expect(passed.dice).toBeNull();
		expect(passed.lastMove).toBeNull();
		expect(passed.phase).toBe("roll");
	});

	test("endTurn refuses to hand over while a dialog prompt is unresolved", () => {
		const rolled = play(at(3), [2, 3]); // lands on unclaimed Ceres → buy prompt
		expect(rolled.prompt?.kind).toBe("buy");
		expect(() => endTurn(rolled)).toThrow(RangeError);
	});

	test("transitions never mutate their input state (clone-then-modify)", () => {
		const before = createGame(3);
		const frozen = structuredClone(before);
		play(before, [2, 3]);
		endTurn(declinePrompt(play(before, [2, 3])));
		payFuelEscape(before);
		expect(before).toEqual(frozen);
	});

	test("rollDice is deterministic for a given randomness source", () => {
		expect(rollDice(() => 0)).toEqual([1, 1]);
		expect(rollDice(() => 0.999999)).toEqual([6, 6]);
		const half = () => 0.5; // deterministic seam: both faces land on 4
		expect(rollDice(half)).toEqual([4, 4]);
	});
});
