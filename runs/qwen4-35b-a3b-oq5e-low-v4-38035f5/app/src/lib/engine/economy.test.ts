/**
 * Milestone 2 — pure economy math unit tests (docs/3-milestone-economy.md §2–3).
 * Ownership records are built inline; every rule below is pinned to a concrete assertion.
 */
import { describe, expect, it } from "vitest";
import { spaceAt } from "./board";
import {
	buildCost,
	canBuildOn,
	computeRent,
	countGalaxies,
	GALAXY_RENT,
	holdsPair,
	isPurchasable,
	liquidationValue,
	ownerOf,
	TARIFF_START_ROUND,
	tariffMultiplier,
	tierLabel,
} from "./economy";
import type { OwnedTile, PropertySpace } from "./types";

function own(ownerId: number, outposts: OwnedTile["outposts"] = 0, mortgaged = false): OwnedTile {
	return { ownerId, outposts, mortgaged };
}

function property(index: number): PropertySpace {
	const space = spaceAt(index);
	if (space.kind !== "property") {
		throw new Error(`Sector ${index} is not a property`);
	}
	return space;
}

describe("computeRent — planets & moons", () => {
	it("returns 0 for unowned and mortgaged tiles", () => {
		expect(computeRent({}, 5)).toBe(0);
		expect(computeRent({ 5: own(0, 0, true) }, 5)).toBe(0);
	});

	it("scales by Outpost/Starbase tier (index = outposts, 4 = starbase)", () => {
		const space = property(5);
		for (const outposts of [0, 1, 2, 3, 4] as const) {
			const rent = computeRent({ 5: own(0, outposts) }, 5);
			expect(rent).toBe(space.rentTiers[outposts]);
		}
		expect(computeRent({ 5: own(0, 4) }, 5)).toBe(space.rentTiers[4]);
	});

	it("doubles rent under the System Bonus when both pair tiles are owned unmortgaged", () => {
		const mercury = property(1); // Mercury ↔ Venus pair
		const venus = property(2);
		expect(computeRent({ 1: own(0), 2: own(0) }, 1)).toBe((mercury.rentTiers[0] ?? 0) * 2);
		expect(computeRent({ 1: own(0), 2: own(0) }, 2)).toBe((venus.rentTiers[0] ?? 0) * 2);
	});

	it("withholds the System Bonus when the pair is incomplete or the pair-mate is mortgaged", () => {
		const space = property(1);
		expect(computeRent({ 1: own(0) }, 1)).toBe(space.rentTiers[0]);
		expect(computeRent({ 1: own(0), 2: own(0, 0, true) }, 1)).toBe(space.rentTiers[0]);
	});

	it("collects 0 rent from a mortgaged tile even while the pair bonus would apply", () => {
		expect(computeRent({ 1: own(0, 0, true), 2: own(0) }, 1)).toBe(0);
	});
});

describe("computeRent — galaxies", () => {
	it("scales by the count of unmortgaged galaxies owned (1→25 … 4→200)", () => {
		const single = { 3: own(0) };
		expect(computeRent(single, 3)).toBe(25);
		expect(computeRent({ ...single, 10: own(0) }, 3)).toBe(50);
		expect(computeRent({ ...single, 10: own(0), 17: own(0) }, 3)).toBe(100);
		expect(computeRent({ ...single, 10: own(0), 17: own(0), 24: own(0) }, 3)).toBe(200);
	});

	it("counts only the landed owner's galaxies and excludes mortgaged ones", () => {
		const owned = { 3: own(0), 10: own(0), 17: own(1), 24: own(0, 0, true) };
		expect(countGalaxies(owned, 0)).toBe(2);
		expect(computeRent(owned, 3)).toBe(GALAXY_RENT[2] ?? 0);
	});

	it("collects 0 rent from a mortgaged galaxy", () => {
		expect(computeRent({ 3: own(0, 0, true), 10: own(0) }, 3)).toBe(0);
	});
});

describe("Deep-Space Tariff — late-round rent escalation (M4)", () => {
	it("holds baseline 1× through round 25 (early-game math untouched)", () => {
		expect(tariffMultiplier(1)).toBe(1);
		expect(tariffMultiplier(TARIFF_START_ROUND - 1)).toBe(1);
		expect(tariffMultiplier(TARIFF_START_ROUND)).toBe(1);
	});

	it("scales +5% per round past the tariff start", () => {
		expect(tariffMultiplier(26)).toBeCloseTo(1.05);
		expect(tariffMultiplier(45)).toBeCloseTo(2);
		expect(tariffMultiplier(75)).toBeCloseTo(3.5);
	});

	it("escalates computed planet rent (rounded to whole CR) after the start", () => {
		// Mars: base 17, Outpost 1 = 83.
		expect(computeRent({ 5: own(0, 1) }, 5, 25)).toBe(83);
		expect(computeRent({ 5: own(0, 1) }, 5, 26)).toBe(87); // 83 × 1.05 → 87.15 → 87
		// System Bonus doubling applies before the tariff: 83 × 2 × 2 = 332 at round 45.
		expect(computeRent({ 5: own(0, 1), 6: own(0) }, 5, 45)).toBe(332);
	});

	it("escalates galaxy rent too", () => {
		expect(computeRent({ 3: own(0) }, 3, 26)).toBe(26); // 25 × 1.05 → 26.25 → 26
	});

	it("defaults to round 1 so every pre-M4 assertion stays byte-identical", () => {
		expect(computeRent({ 5: own(0, 2) }, 5)).toBe(property(5).rentTiers[2]);
		expect(computeRent({ 3: own(0) }, 3)).toBe(25);
	});
});

describe("build, liquidation & helper values", () => {
	it("prices an upgrade tier at the property's list price and refunds 50% floored", () => {
		expect(buildCost(property(1))).toBe(60); // Mercury
		expect(liquidationValue(60)).toBe(30);
		expect(liquidationValue(61)).toBe(30);
		expect(liquidationValue(1)).toBe(0);
	});

	it("gates the Starbase on the full unmortgaged pair; Outposts 1–3 need no pair", () => {
		const mars = property(5);
		expect(canBuildOn({ 5: own(0) }, mars, 0)).toBe(true);
		expect(canBuildOn({ 5: own(0, 2) }, mars, 0)).toBe(true);
		expect(canBuildOn({ 5: own(0, 3) }, mars, 0)).toBe(false);
		expect(canBuildOn({ 5: own(0, 3), 6: own(0) }, mars, 0)).toBe(true);
		expect(canBuildOn({ 5: own(0, 3), 6: own(0, 0, true) }, mars, 0)).toBe(false);
		expect(canBuildOn({ 5: own(0, 4), 6: own(0) }, mars, 0)).toBe(false);
		expect(canBuildOn({}, mars, 0)).toBe(false);
		expect(canBuildOn({ 5: own(1) }, mars, 0)).toBe(false);
	});

	it("holdsPair requires both tiles owned by the same commander, unmortgaged", () => {
		const venus = property(2);
		expect(holdsPair({ 1: own(0), 2: own(0) }, venus, 0)).toBe(true);
		expect(holdsPair({ 1: own(0), 2: own(1) }, venus, 0)).toBe(false);
		expect(holdsPair({ 2: own(0) }, venus, 0)).toBe(false);
		expect(holdsPair({ 1: own(0, 0, true), 2: own(0) }, venus, 0)).toBe(false);
	});

	it("ownerOf treats an absent record entry as unowned", () => {
		expect(ownerOf({}, 5)).toBeUndefined();
		expect(ownerOf({ 5: own(2) }, 5)?.ownerId).toBe(2);
	});

	it("isPurchasable covers planets, moons and galaxies only", () => {
		expect(isPurchasable(spaceAt(5))).toBe(true);
		expect(isPurchasable(spaceAt(3))).toBe(true);
		expect(isPurchasable(spaceAt(4))).toBe(false);
		expect(isPurchasable(spaceAt(0))).toBe(false);
		expect(isPurchasable(spaceAt(14))).toBe(false);
	});

	it("labels tiers for dispatch copy", () => {
		expect(tierLabel(0)).toBe("Base charter");
		expect(tierLabel(2)).toBe("Outpost 2");
		expect(tierLabel(4)).toBe("Starbase");
	});
});
