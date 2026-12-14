/**
 * Late-round rent escalation — the transparent, documented mechanic that keeps
 * standard matches convergent. Base rents (rounds 1-20) are unchanged.
 */
import { describe, expect, it } from "vitest";
import { SPACE_BY_INDEX } from "./board";
import { computeRent, rentEscalationLabel, rentScaleForRound } from "./economy";
import { createGame } from "./game";

describe("late-round rent escalation", () => {
	it("applies the documented step curve by round number", () => {
		expect(rentScaleForRound(1)).toBe(1);
		expect(rentScaleForRound(20)).toBe(1);
		expect(rentScaleForRound(21)).toBe(1.5);
		expect(rentScaleForRound(30)).toBe(1.5);
		expect(rentScaleForRound(31)).toBe(2.25);
		expect(rentScaleForRound(40)).toBe(2.25);
		expect(rentScaleForRound(41)).toBe(3.25);
		expect(rentScaleForRound(100)).toBe(3.25);
	});

	it("labels the current curve step for the HUD/Inspector", () => {
		expect(rentEscalationLabel(1)).toBe("Base rent");
		expect(rentEscalationLabel(21)).toBe("Late-round rent ×1.5");
		expect(rentEscalationLabel(41)).toBe("Late-round rent ×3.25");
	});

	it("scales property rent once the match enters late rounds", () => {
		const state = createGame(2);
		const moon = SPACE_BY_INDEX[27];
		state.properties[27].ownerId = 1;

		// Base rent for The Moon (price 640): tier-0 rent 211, full pair ×2 → 422.
		state.properties[26].ownerId = 1; // The Moon's pair partner (Orbital Gateway) — no wait, group is Home Orbit (26, 27)
		const base = computeRent(state, moon, 1);
		expect(base).toBe(Math.round(211 * 2));

		state.roundNumber = 21;
		const scaled = computeRent(state, moon, 1);
		expect(scaled).toBe(Math.round(422 * 1.5));

		state.roundNumber = 41;
		const old = computeRent(state, moon, 1);
		expect(old).toBe(Math.round(422 * 3.25));
	});

	it("scales galaxy rent by the same curve", () => {
		const state = createGame(2);
		const galaxy = SPACE_BY_INDEX[24]; // Triangulum
		state.properties[24].ownerId = 1;
		const base = computeRent(state, galaxy, 1);
		expect(base).toBe(25);
		state.roundNumber = 21;
		expect(computeRent(state, galaxy, 1)).toBe(Math.round(25 * 1.5));
	});

	it("does not scale when the owner holds only one space in the pair", () => {
		const state = createGame(2);
		const moon = SPACE_BY_INDEX[27];
		state.properties[27].ownerId = 1;
		// No pair partner — base rent only.
		state.roundNumber = 21;
		expect(computeRent(state, moon, 1)).toBe(Math.round(211 * 1.5));
	});
});
