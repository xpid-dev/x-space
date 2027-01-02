import { describe, expect, it } from "vitest";
import { BOARD, CORNER_INDICES, getSpace } from "./board";
import type { SectorId, SpaceIndex } from "./types";

describe("canonical board", () => {
	it("contains every index exactly once in clockwise ring order", () => {
		expect(BOARD).toHaveLength(28);
		expect(BOARD.map((space) => space.index)).toEqual(
			Array.from({ length: 28 }, (_, index) => index),
		);
		expect(new Set(BOARD.map((space) => space.name)).size).toBe(26);
	});

	it("keeps the four corners at their rule-critical indices", () => {
		expect(CORNER_INDICES).toEqual([0, 7, 14, 21]);
		expect(BOARD.filter((space) => space.kind === "corner").map((space) => space.index)).toEqual([
			0, 7, 14, 21,
		]);
		expect(getSpace(0)).toMatchObject({ name: "Earth", corner: "earth" });
		expect(getSpace(7)).toMatchObject({ name: "Wormhole Alpha", corner: "wormhole-alpha" });
		expect(getSpace(14)).toMatchObject({ name: "Black Hole", corner: "black-hole" });
		expect(getSpace(21)).toMatchObject({ name: "Wormhole Beta", corner: "wormhole-beta" });
	});

	it("has sixteen properties in eight distinct pairs", () => {
		const properties = BOARD.filter((space) => space.kind === "property");
		expect(properties).toHaveLength(16);
		const groups = new Set<SectorId>();
		for (const space of properties) {
			groups.add(space.group);
			expect(space.price).toBeGreaterThan(0);
			expect(space.rents).toHaveLength(5);
			expect(space.rents.every((rent) => rent > 0)).toBe(true);
		}
		expect(groups.size).toBe(8);
		for (const group of groups) {
			expect(properties.filter((space) => space.group === group)).toHaveLength(2);
		}
		expect(getSpace(27)).toMatchObject({ name: "The Moon", group: "home-orbit" });
	});

	it("keeps galaxy, card, and corner data explicit", () => {
		const galaxies = BOARD.filter((space) => space.kind === "galaxy");
		expect(galaxies).toHaveLength(4);
		for (const galaxy of galaxies) {
			expect(galaxy.rentByOwnership).toEqual([25, 50, 100, 200]);
		}
		expect(BOARD.filter((space) => space.kind === "card" && space.deck === "anomaly")).toHaveLength(
			2,
		);
		expect(
			BOARD.filter((space) => space.kind === "card" && space.deck === "transmission"),
		).toHaveLength(2);
		expect(
			BOARD.every((space) => Number.isInteger(space.index) && space.index >= 0 && space.index < 28),
		).toBe(true);
	});

	it("rejects an unknown index instead of returning a partial space", () => {
		expect(() => getSpace(28 as SpaceIndex)).toThrow("Unknown board space");
	});
});
