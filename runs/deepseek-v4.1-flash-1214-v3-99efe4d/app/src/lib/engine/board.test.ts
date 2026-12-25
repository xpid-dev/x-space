import { describe, expect, it } from "vitest";
import {
	BLACK_HOLE_INDEX,
	BOARD,
	BOARD_SIZE,
	COLOR_GROUPS,
	EARTH_INDEX,
	getSpace,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
} from "./board";
import type { PropertySpace } from "./types";

function properties(): PropertySpace[] {
	return BOARD.filter((space): space is PropertySpace => space.kind === "property");
}

describe("data-driven board", () => {
	it("contains 28 spaces with matching indices and unique ids", () => {
		expect(BOARD).toHaveLength(BOARD_SIZE);
		expect(BOARD_SIZE).toBe(28);
		expect(new Set(BOARD.map((space) => space.id)).size).toBe(28);
		expect(BOARD.map((space) => space.index)).toEqual(Array.from({ length: 28 }, (_, i) => i));
		for (const space of BOARD) {
			expect(space.name.length).toBeGreaterThan(0);
			expect(getSpace(space.index)).toBe(space);
		}
	});

	it("fixes the four corners at canonical clockwise indices", () => {
		expect(getSpace(EARTH_INDEX)).toMatchObject({
			kind: "corner",
			name: "Earth",
			corner: "earth",
		});
		expect(getSpace(WORMHOLE_ALPHA_INDEX)).toMatchObject({
			kind: "corner",
			name: "Wormhole Alpha",
			corner: "wormhole-alpha",
		});
		expect(getSpace(BLACK_HOLE_INDEX)).toMatchObject({
			kind: "corner",
			name: "Black Hole",
			corner: "black-hole",
		});
		expect(getSpace(WORMHOLE_BETA_INDEX)).toMatchObject({
			kind: "corner",
			name: "Wormhole Beta",
			corner: "wormhole-beta",
		});
		expect(getSpace(27).name).toBe("The Moon");
	});

	it("has 16 properties forming 8 pairs across every color group", () => {
		const list = properties();
		expect(list).toHaveLength(16);
		for (const group of COLOR_GROUPS) {
			const members = list.filter((space) => space.colorGroup === group);
			expect(members).toHaveLength(2);
		}
	});

	it("has 4 galaxies, 4 card spaces, and monotonic pricing", () => {
		const galaxies = BOARD.filter((space) => space.kind === "galaxy");
		const cards = BOARD.filter((space) => space.kind === "card");
		expect(galaxies).toHaveLength(4);
		expect(cards).toHaveLength(4);
		expect(cards.filter((space) => space.deck === "cosmic-anomaly")).toHaveLength(2);
		expect(cards.filter((space) => space.deck === "subspace-transmission")).toHaveLength(2);

		for (const space of properties()) {
			expect(space.price).toBeGreaterThan(0);
			expect(space.rentTiers).toHaveLength(5);
			for (let i = 1; i < space.rentTiers.length; i += 1) {
				expect(space.rentTiers[i]).toBeGreaterThan(space.rentTiers[i - 1]);
			}
		}
		const propertyPrices = properties().map((space) => space.price);
		expect([...propertyPrices].sort((a, b) => a - b)).toEqual(propertyPrices);

		for (const galaxy of galaxies) {
			expect(galaxy.price).toBeGreaterThan(0);
			expect(galaxy.rentByGalaxyCount).toHaveLength(4);
			for (let i = 1; i < galaxy.rentByGalaxyCount.length; i += 1) {
				expect(galaxy.rentByGalaxyCount[i]).toBeGreaterThan(galaxy.rentByGalaxyCount[i - 1]);
			}
		}
	});

	it("throws RangeError for out-of-range lookups", () => {
		expect(() => getSpace(-1)).toThrow(RangeError);
		expect(() => getSpace(28)).toThrow(RangeError);
		expect(() => getSpace(1.5)).toThrow(RangeError);
	});
});
