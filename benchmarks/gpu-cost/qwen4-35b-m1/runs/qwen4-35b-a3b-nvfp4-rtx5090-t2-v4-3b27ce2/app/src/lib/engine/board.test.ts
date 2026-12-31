import { describe, expect, it } from "vitest";
import { BOARD, BOARD_SIZE, CORNER_INDICES, SECTOR_TOKEN, spaceAt } from "./board";
import type { PropertySpace, SectorGroup } from "./types";

describe("board ring", () => {
	it("has exactly 28 spaces with canonical indices", () => {
		expect(BOARD).toHaveLength(BOARD_SIZE);
		BOARD.forEach((space, index) => {
			expect(space.index).toBe(index);
		});
	});

	it("places the four corner mechanics at 0/7/14/21", () => {
		expect(spaceAt(0)).toMatchObject({ kind: "corner", corner: "earth", name: "Earth" });
		expect(spaceAt(7)).toMatchObject({ kind: "corner", corner: "wormhole-alpha" });
		expect(spaceAt(14)).toMatchObject({ kind: "corner", corner: "blackhole", name: "Black Hole" });
		expect(spaceAt(21)).toMatchObject({ kind: "corner", corner: "wormhole-beta" });
		expect(CORNER_INDICES).toEqual({ earth: 0, wormholeAlpha: 7, blackhole: 14, wormholeBeta: 21 });
	});

	it("ends the ring on The Moon in the Home Orbit pair", () => {
		expect(spaceAt(27)).toMatchObject({ kind: "property", name: "The Moon", group: "home-orbit" });
		expect(spaceAt(26)).toMatchObject({
			kind: "property",
			name: "Orbital Gateway",
			group: "home-orbit",
		});
	});

	it("follows the P,P,G,C,P,P rhythm on every side", () => {
		const sides = [
			[1, 2, 3, 4, 5, 6],
			[8, 9, 10, 11, 12, 13],
			[15, 16, 17, 18, 19, 20],
			[22, 23, 24, 25, 26, 27],
		];
		for (const side of sides) {
			const kinds = side.map((index) => spaceAt(index).kind);
			expect(kinds).toEqual(["property", "property", "galaxy", "card", "property", "property"]);
		}
	});

	it("has 4 galaxies, 4 card spaces (2 anomaly / 2 subspace), and 16 properties", () => {
		const galaxies = BOARD.filter((s) => s.kind === "galaxy").map((s) => s.index);
		const cards = BOARD.filter((s) => s.kind === "card");
		expect(galaxies).toEqual([3, 10, 17, 24]);
		expect(cards.map((c) => c.index)).toEqual([4, 11, 18, 25]);
		expect(cards.filter((c) => c.deck === "anomaly")).toHaveLength(2);
		expect(cards.filter((c) => c.deck === "subspace")).toHaveLength(2);
		expect(BOARD.filter((s) => s.kind === "property")).toHaveLength(16);
		expect(BOARD.filter((s) => s.kind === "corner")).toHaveLength(4);
	});

	it("pairs 8 sector groups with exactly 2 properties each", () => {
		const groups = new Map<SectorGroup, PropertySpace[]>();
		for (const space of BOARD) {
			if (space.kind !== "property") continue;
			const list = groups.get(space.group) ?? [];
			list.push(space);
			groups.set(space.group, list);
		}
		expect(groups.size).toBe(8);
		for (const [, members] of groups) {
			expect(members).toHaveLength(2);
			for (const member of members) {
				expect(member.price).toBeGreaterThan(0);
				expect(member.rentTiers.length).toBeGreaterThan(0);
				expect(SECTOR_TOKEN[member.group]).toMatch(/^--sector-/);
			}
		}
	});

	it("wraps lookups defensively around the ring", () => {
		expect(spaceAt(-1)).toMatchObject({ index: 27 });
		expect(spaceAt(28)).toMatchObject({ index: 0 });
		expect(spaceAt(59)).toMatchObject({ index: 3 });
	});
});
