import { describe, expect, it } from "vitest";
import {
	BLACK_HOLE_INDEX,
	BOARD,
	cornerSpace,
	EARTH_INDEX,
	getSpace,
	perimeterCoord,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
} from "./board";
import { BOARD_SIZE } from "./types";

describe("board layout", () => {
	it("has exactly 28 uniquely-indexed spaces", () => {
		expect(BOARD).toHaveLength(BOARD_SIZE);
		BOARD.forEach((space, index) => {
			expect(space.index).toBe(index);
		});
	});

	it("places the four corner mechanics at 0, 7, 14 and 21", () => {
		expect(getSpace(EARTH_INDEX).kind).toBe("earth");
		expect(getSpace(WORMHOLE_ALPHA_INDEX)).toMatchObject({
			name: "Wormhole Alpha",
			kind: "wormhole",
			target: WORMHOLE_BETA_INDEX,
		});
		expect(getSpace(BLACK_HOLE_INDEX)).toMatchObject({ name: "Black Hole", kind: "blackhole" });
		expect(getSpace(WORMHOLE_BETA_INDEX)).toMatchObject({
			name: "Wormhole Beta",
			kind: "wormhole",
			target: WORMHOLE_ALPHA_INDEX,
		});
		expect(getSpace(27).name).toBe("The Moon");
	});

	it("lays every space on the 8x8 perimeter with unique coordinates", () => {
		const cells = new Set<string>();
		for (const space of BOARD) {
			expect(space).toMatchObject(perimeterCoord(space.index));
			const onEdge = space.row === 0 || space.row === 7 || space.col === 0 || space.col === 7;
			expect(onEdge, `${space.name} must sit on the perimeter`).toBe(true);
			cells.add(`${space.row},${space.col}`);
		}
		expect(cells.size).toBe(BOARD_SIZE); // no two spaces share a cell
	});

	it("starts at bottom-right and travels clockwise", () => {
		expect(getSpace(0)).toMatchObject({ row: 7, col: 7 }); // bottom-right
		expect(getSpace(7)).toMatchObject({ row: 7, col: 0 }); // bottom-left
		expect(getSpace(14)).toMatchObject({ row: 0, col: 0 }); // top-left
		expect(getSpace(21)).toMatchObject({ row: 0, col: 7 }); // top-right
		expect(getSpace(27)).toMatchObject({ row: 6, col: 7 }); // just above Earth
	});

	it("wraps lookups modulo the board size", () => {
		expect(getSpace(28).index).toBe(0);
		expect(getSpace(-1).index).toBe(27);
		expect(() => perimeterCoord(28)).toThrowError(/out of range/);
	});

	it("defines 16 properties in 8 color pairs with prices and 4 rent tiers", () => {
		const properties = BOARD.filter((s) => s.kind === "property");
		expect(properties).toHaveLength(16);
		const groups = new Map<string, number>();
		for (const property of properties) {
			expect(property.price).toBeGreaterThan(0);
			expect(property.rents).toHaveLength(4);
			expect([...property.rents].every((rent) => rent > 0)).toBe(true);
			groups.set(property.group, (groups.get(property.group) ?? 0) + 1);
		}
		expect([...groups.values()]).toEqual([2, 2, 2, 2, 2, 2, 2, 2]);
	});

	it("defines 4 Galaxies and 4 Card spaces (2 anomaly, 2 transmission)", () => {
		const galaxies = BOARD.filter((s) => s.kind === "galaxy");
		const cards = BOARD.filter((s) => s.kind === "card");
		expect(galaxies).toHaveLength(4);
		expect(cards).toHaveLength(4);
		expect(cards.filter((c) => c.kind === "card" && c.deck === "anomaly")).toHaveLength(2);
		expect(cards.filter((c) => c.kind === "card" && c.deck === "transmission")).toHaveLength(2);
	});

	it("follows the 2-property → Galaxy → Card → 2-property rhythm on each side", () => {
		const sides: number[][] = [
			[1, 2, 3, 4, 5, 6],
			[8, 9, 10, 11, 12, 13],
			[15, 16, 17, 18, 19, 20],
			[22, 23, 24, 25, 26, 27],
		];
		for (const side of sides) {
			const kinds = side.map((index) => getSpace(index).kind);
			expect(kinds, `side ${side.join(",")} rhythm`).toEqual([
				"property",
				"property",
				"galaxy",
				"card",
				"property",
				"property",
			]);
		}
	});

	it("cornerSpace validates its index", () => {
		expect(cornerSpace(14).kind).toBe("blackhole");
		expect(() => cornerSpace(1)).toThrowError(/not a corner space/);
	});
});
