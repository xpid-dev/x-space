import { describe, expect, it } from "vitest";
import { getSpace } from "./board";
import { baseRentForSpace, rentForSpace, upgradeCost } from "./economy";
import {
	RENT_SURGE_INTERVAL,
	RENT_SURGE_START_ROUND,
	rentEscalationMultiplier,
} from "./escalation";
import { createGame } from "./game";
import { createSeededRng } from "./rng";
import type { Ownership } from "./types";

describe("Market Surge rent escalation", () => {
	it("starts at ×1 and rises by 1 every interval after round 3", () => {
		expect(RENT_SURGE_START_ROUND).toBe(3);
		expect(RENT_SURGE_INTERVAL).toBe(2);
		expect([1, 2].map(rentEscalationMultiplier)).toEqual([1, 1]);
		expect([3, 4].map(rentEscalationMultiplier)).toEqual([2, 2]);
		expect([5, 6].map(rentEscalationMultiplier)).toEqual([3, 3]);
		expect([7, 10, 21].map(rentEscalationMultiplier)).toEqual([4, 5, 11]);
		expect(rentEscalationMultiplier(0)).toBe(1);
		expect(rentEscalationMultiplier(Number.NaN)).toBe(1);
	});

	it("scales charged rent while leaving base tables and upgrade costs stable", () => {
		const base = createGame(2, { rng: createSeededRng(3) });
		const ownership: (Ownership | null)[] = base.ownership.map(() => null);
		const owned = { ...base, round: 1, ownership };
		ownership[1] = { ownerId: 0, level: 2, mortgaged: false };
		const mercury = getSpace(1);
		if (mercury.kind !== "property") throw new Error("Mercury must be a property");
		expect(upgradeCost(mercury)).toBe(30);

		const early = rentForSpace(owned, 1);
		const baseRent = baseRentForSpace(owned, 1);
		expect(early).toBe(baseRent);

		expect(rentForSpace({ ...owned, round: 3 }, 1)).toBe(baseRent * 2);
		expect(rentForSpace({ ...owned, round: 5 }, 1)).toBe(baseRent * 3);
		expect(baseRentForSpace({ ...owned, round: 5 }, 1)).toBe(baseRent);
	});

	it("charges zero rent on mortgaged assets at any escalation tier", () => {
		const base = createGame(2, { rng: createSeededRng(4) });
		const ownership: (Ownership | null)[] = base.ownership.map(() => null);
		ownership[1] = { ownerId: 0, level: 2, mortgaged: true };
		const state = { ...base, round: 9, ownership };
		expect(rentForSpace(state, 1)).toBe(0);
	});
});
