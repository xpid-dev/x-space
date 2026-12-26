/**
 * Unit tests for the Late-Round Rent Scaling escalation mechanic
 * (transparent, UI-documented balancing rule added in Milestone 4).
 */

import { describe, expect, test } from "vitest";
import { BOARD_INDEX_MAP } from "./board";
import { escalationMultiplier, rentFor, STARBASE_RENT_RATIO } from "./economy";
import { createGame } from "./game";
import type { GameState, SpaceOwnership } from "./types";

const MERCURY = 1;

function spaceAt(index: number) {
	const space = BOARD_INDEX_MAP.get(index);
	if (!space) throw new Error(`bad index ${index}`);
	return space;
}

/** Set ownership directly on a state (test fixture helper, no rules applied). */
function own(state: GameState, index: number, ownership: SpaceOwnership): GameState {
	return { ...state, ownership: { ...state.ownership, [index]: ownership } };
}

describe("escalationMultiplier", () => {
	test("rounds ≤ 20 are unchanged (×1.0)", () => {
		for (const round of [1, 10, 20]) expect(escalationMultiplier(round)).toBe(1);
	});

	test("+25% every 2 rounds after round 20", () => {
		expect(escalationMultiplier(21)).toBe(1);
		expect(escalationMultiplier(22)).toBe(1.25);
		expect(escalationMultiplier(23)).toBe(1.25);
		expect(escalationMultiplier(24)).toBe(1.5);
		expect(escalationMultiplier(30)).toBe(2.25);
	});

	test("capped at 8×", () => {
		expect(escalationMultiplier(120)).toBe(8);
		expect(escalationMultiplier(76)).toBe(8);
		for (const round of [90, 400]) expect(escalationMultiplier(round)).toBe(8);
	});
});

describe("rentFor with escalation", () => {
	test("round 20 and earlier: rent equals the pre-escalation value", () => {
		let state = createGame(2);
		state = own(state, MERCURY, { ownerId: 1, outposts: 0, starbase: false });
		expect(rentFor(state, MERCURY)).toBe(10); // unbuilt Mercury base rent
	});

	test("late rounds scale rent (capped)", () => {
		let state = createGame(2);
		state = own(state, MERCURY, { ownerId: 1, outposts: 0, starbase: false });
		// Round 22 → 1.25× … unbuilt rent 10 → 13
		state = { ...state, round: 22 };
		expect(rentFor(state, MERCURY)).toBe(13);
		// Round 40 → 3.5× … unbuilt rent 10 → 35
		state = { ...state, round: 40 };
		expect(rentFor(state, MERCURY)).toBe(35);
		// Round 200 → capped 8×
		state = { ...state, round: 200 };
		expect(rentFor(state, MERCURY)).toBe(80);
	});

	test("starbase rent scales with the pair bonus too", () => {
		let state = createGame(2);
		const space = spaceAt(MERCURY);
		if (space.type !== "property") throw new Error("not a property");
		state = own(state, MERCURY, { ownerId: 1, outposts: 0, starbase: true });
		state = { ...state, round: 40 };
		const base = Math.round(space.rentTiers[2] * STARBASE_RENT_RATIO);
		// No pair completed → ×3.5 with escalation (no pair bonus).
		expect(rentFor(state, MERCURY)).toBe(Math.round(base * 3.5));
	});
});
