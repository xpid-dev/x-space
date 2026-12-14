/**
 * Deterministic, headless unit tests for the three optional Fast-Pace
 * Modifiers (Quick Start, Turn Limit, Hostile Takeover). Modifiers are
 * opt-in: `createGame` never flips one on by itself (docs/ENGINEERING.md §1).
 */

import { describe, expect, test } from "vitest";
import { boardAt } from "./board";
import { TURN_LIMIT_ROUNDS as TURN_LIMIT } from "./cards";
import {
	currentRound,
	netWorth,
	payRentAndPass,
	takeoverDeed,
	takeoverPrice,
	turnLimitReached,
	winnerId,
} from "./economy";
import { createGame, endTurn, rollDiceAndMove } from "./game";
import { mulberry32 } from "./rng";
import type { GameState, SpeedModifiers } from "./types";

const ALL_OFF: SpeedModifiers = { quickStart: false, turnLimit: false, hostileTakeover: false };

/** Fixture helper: override one player's raw fields (never a gameplay path). */
function reboard(state: GameState): GameState {
	return structuredClone(state);
}

/* --------------------------------- quick start -------------------------------- */

describe("Quick Start", () => {
	test("deals every crew exactly two unowned properties, free of charge", () => {
		for (const count of [2, 3, 4] as const) {
			const s = createGame(count, {
				rng: mulberry32(7),
				modifiers: { ...ALL_OFF, quickStart: true },
			});
			const owned = Object.values(s.properties);
			expect(owned).toHaveLength(count * 2);
			for (const p of s.players) {
				const deeds = owned.filter((rec) => rec.ownerId === p.id);
				expect(deeds).toHaveLength(2);
				expect(deeds.every((rec) => rec.buildings === 0 && !rec.mortgaged)).toBe(true);
				expect(p.credits).toBe(1500); // dealt, not purchased — credits never move
			}
			// Only planets/moons get dealt (never warp gates or card spaces)…
			for (const index of Object.keys(s.properties)) {
				expect(boardAt(Number(index)).type).toBe("property");
			}
			// …and a 4-crew game (8 deeds) cannot run dry on the 16-deed ring.
			expect(Object.keys(s.properties).length).toBe(count * 2);
		}
	});

	test("is deterministic under a seed and never deals the same deed twice", () => {
		const deal = () => {
			const s = createGame(4, {
				rng: mulberry32(11),
				modifiers: { ...ALL_OFF, quickStart: true },
			});
			return Object.entries(s.properties).map(([i, rec]) => `${i}:${rec.ownerId}`);
		};
		const first = deal();
		expect(deal()).toEqual(first);
		expect(new Set(first).size).toBe(8); // eight deeds, eight distinct holders
	});

	test("stays OFF unless explicitly toggled", () => {
		const plain = createGame(2, { rng: mulberry32(7) });
		expect(plain.properties).toEqual({});
		expect(plain.modifiers).toEqual(ALL_OFF);
	});
});

/* --------------------------------- turn limit --------------------------------- */

/** Hand over `times` turns (no rolls — pure rotation) with nobody prompted. */
function rotate(state: GameState, times: number): GameState {
	let s = state;
	for (let i = 0; i < times; i++) s = endTurn(s);
	return s;
}

describe("Turn Limit", () => {
	test("after 20 rounds per crew the richest crew (net worth, not cash) is crowned", () => {
		let s = createGame(2, {
			modifiers: { ...ALL_OFF, turnLimit: true },
			rng: mulberry32(5),
		});
		// p0 holds bare cash; p1 holds fewer credits but an estate worth more.
		s = reboard(s);
		if (s.players[0]) s.players[0].credits = 500;
		if (s.players[1]) s.players[1].credits = 100;
		s.properties[27] = { ownerId: "p1", mortgaged: false, buildings: 2 }; // Moon + 2 Outposts
		expect(netWorth(s, "p0")).toBe(500);
		expect(netWorth(s, "p1")).toBe(100 + 400 + 2 * 200); // deed + tower build costs

		// One round short of the cap (19 rounds each = 38 rotations) the match is open.
		expect(winnerId(rotate(s, 38))).toBeNull();
		// One crew over 20 is not enough — the cap runs on EVERY active crew's counter.
		expect(winnerId(rotate(s, 39))).toBeNull();
		const done = rotate(s, 40);
		expect(turnLimitReached(done)).toBe(true);
		expect(winnerId(done)).toBe("p1"); // net worth beats cash
		expect(currentRound(done)).toBe(20); // the HUD tag caps at "Round 20/20"
	});

	test("with the modifier OFF the same rotation never decides a winner", () => {
		const s = createGame(2, { rng: mulberry32(5) }); // Turn Limit off
		const done = rotate(s, 60);
		expect(turnLimitReached(done)).toBe(false);
		expect(winnerId(done)).toBeNull();
	});

	test("the round clock runs on the surviving crews' counters alone", () => {
		let s = createGame(3, {
			modifiers: { ...ALL_OFF, turnLimit: true },
			rng: mulberry32(5),
		});
		s = reboard(s);
		if (s.players[2]) s.players[2].bankrupt = true; // p2 struck its colours early
		if (s.players[1]) s.players[1].credits = 1000;
		s.properties[27] = { ownerId: "p1", mortgaged: false, buildings: 2 }; // p1's estate (1900 ₡)
		// Both survivors need 20 turns; the eliminated crew's stalled counter is ignored.
		const done = rotate(s, 40);
		expect(done.turnsTaken.p2 ?? 0).toBeLessThan(TURN_LIMIT);
		expect(turnLimitReached(done)).toBe(true);
		expect(winnerId(done)).toBe("p1"); // richer estate (1900 ₡) crowns p1 over p0's 1500 ₡ cash
	});
});

/* -------------------------------- hostile takeover ---------------------------- */

describe("Hostile Takeover", () => {
	/** Fixture: p1 owns bare Mars (5); p0 approaches from Venus (2) with a full wallet. */
	function approachingMars(takeover: boolean, buildings = 0): GameState {
		const s = createGame(2, {
			modifiers: { ...ALL_OFF, hostileTakeover: takeover },
			rng: mulberry32(9),
		});
		const clone = reboard(s);
		clone.properties[5] = { ownerId: "p1", mortgaged: false, buildings };
		const p = clone.players[0];
		if (p) p.position = 2;
		return clone;
	}

	test("landing on an UNFORTIFIED enemy deed prompts a 2× buy-out or normal rent", () => {
		const s = approachingMars(true);
		const after = rollDiceAndMove(s, [1, 2]); // p0 lands on Mars
		expect(after.prompt?.kind).toBe("takeover");
		expect(takeoverPrice(after, 5)).toBe(160); // 2 × Mars' 80 ₡ base
	});

	test("taking over transfers the deed and pays the owner exactly 2× base (no rent on top)", () => {
		const s = approachingMars(true);
		const after = rollDiceAndMove(s, [1, 2]);
		const took = takeoverDeed(after);
		expect(took.properties[5]?.ownerId).toBe("p0");
		expect(took.players[0]?.credits).toBe(1500 - 160);
		expect(took.players[1]?.credits).toBe(1500 + 160); // the seller is paid, the lander pays ONCE
	});

	test("paying rent leaves the deed with its owner", () => {
		const s = approachingMars(true);
		const after = rollDiceAndMove(s, [1, 2]);
		const rented = payRentAndPass(after);
		expect(rented.properties[5]?.ownerId).toBe("p1");
		expect(rented.players[1]?.credits).toBe(1500 + 10); // Mars' base rent (single, ×1)
	});

	test("an estate with towers is not takeable — rent just flows as before", () => {
		const s = approachingMars(true, 1); // Mars already has an Outpost
		const after = rollDiceAndMove(s, [1, 2]);
		expect(after.prompt).toBeNull();
		expect(after.players[0]?.credits).toBe(1500 - 44); // Outpost I rent tier pays automatically
	});

	test("a poor lander is never offered the takeover (rent-only path preserved)", () => {
		const s = reboard(approachingMars(true));
		const p = s.players[0];
		if (p) p.credits = 150; // below the 160 ₡ buy-out
		const after = rollDiceAndMove(s, [1, 2]);
		expect(after.prompt).toBeNull(); // rent (10 ₡) auto-pays instead
		expect(after.players[0]?.credits).toBe(140);
	});

	test("with the modifier OFF the same landing pays rent silently (regression guard)", () => {
		const s = approachingMars(false);
		const after = rollDiceAndMove(s, [1, 2]);
		expect(after.prompt).toBeNull();
		expect(after.players[0]?.credits).toBe(1500 - 10);
	});
});
