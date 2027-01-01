import { describe, expect, it } from "vitest";
import {
	BOARD,
	BOARD_SIZE,
	SPACE_BY_INDEX,
	spaceByIndex,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
} from "./board";

describe("BOARD", () => {
	it("has 28 spaces with unique sequential indices", () => {
		expect(BOARD).toHaveLength(BOARD_SIZE);
		expect(BOARD.map((s) => s.index)).toEqual(Array.from({ length: 28 }, (_, i) => i));
		expect(new Set(BOARD.map((s) => s.name)).size).toBeGreaterThan(0);
	});

	it("places the four corners at 0 / 7 / 14 / 21", () => {
		expect(spaceByIndex(0)).toMatchObject({ kind: "corner", cornerKind: "earth", name: "Earth" });
		expect(spaceByIndex(WORMHOLE_ALPHA_INDEX)).toMatchObject({
			kind: "corner",
			cornerKind: "wormhole-alpha",
		});
		expect(spaceByIndex(14)).toMatchObject({ kind: "corner", cornerKind: "black-hole" });
		expect(spaceByIndex(WORMHOLE_BETA_INDEX)).toMatchObject({
			kind: "corner",
			cornerKind: "wormhole-beta",
		});
		expect(spaceByIndex(27)).toMatchObject({ name: "The Moon", kind: "property" });
	});

	it("has 16 properties in 8 pairs, 4 galaxies and 4 card spaces", () => {
		const properties = BOARD.filter((s) => s.kind === "property");
		const galaxies = BOARD.filter((s) => s.kind === "galaxy");
		const cards = BOARD.filter((s) => s.kind === "card");
		expect(properties).toHaveLength(16);
		expect(galaxies).toHaveLength(4);
		expect(cards).toHaveLength(4);
		const groups = new Map<string, number>();
		for (const space of properties) {
			groups.set(space.groupId, (groups.get(space.groupId) ?? 0) + 1);
		}
		expect([...groups.values()].sort()).toEqual([2, 2, 2, 2, 2, 2, 2, 2]);
		expect(cards.filter((s) => s.cardKind === "anomaly")).toHaveLength(2);
		expect(cards.filter((s) => s.cardKind === "subspace")).toHaveLength(2);
	});

	it("prices rise by sector, with The Moon the priciest property", () => {
		const prices = BOARD.filter(
			(s): s is Extract<(typeof BOARD)[number], { kind: "property" }> => s.kind === "property",
		).map((s) => s.price);
		expect([...prices].sort((a, b) => a - b).at(-1)).toBe(400);
		expect(prices).toEqual([...prices].sort((a, b) => a - b));
	});

	it("every purchasable space carries a 5-tier rent ladder starting at baseRent", () => {
		for (const space of BOARD) {
			if (space.kind === "property" || space.kind === "galaxy") {
				expect(space.rentTiers).toHaveLength(5);
				expect(space.baseRent).toBe(space.rentTiers[0]);
				expect(space.price).toBeGreaterThan(0);
			}
		}
	});

	it("SPACE_BY_INDEX mirrors the board and spaceByIndex guards bad indices", () => {
		for (const space of BOARD) expect(SPACE_BY_INDEX[space.index]).toBe(space);
		expect(() => spaceByIndex(28)).toThrow(RangeError);
	});
});
