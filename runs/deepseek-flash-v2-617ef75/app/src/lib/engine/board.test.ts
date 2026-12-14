import { describe, expect, it } from "vitest";
import {
	BLACK_HOLE_INDEX,
	BOARD,
	BOARD_SIZE,
	COLOR_GROUPS,
	EARTH_INDEX,
	GRID_SIZE,
	getSpace,
	perimeterCoordinate,
	THE_MOON_INDEX,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
} from "./board";

describe("board definition", () => {
	it("defines all 28 perimeter spaces in clockwise order", () => {
		expect(BOARD).toHaveLength(BOARD_SIZE);
		for (const [index, space] of BOARD.entries()) {
			expect(space.index).toBe(index);
		}
		const nonCardNames = BOARD.filter((space) => space.kind !== "card").map((space) => space.name);
		expect(new Set(nonCardNames).size).toBe(nonCardNames.length);
	});

	it("places every space on a unique 8x8 perimeter cell", () => {
		const cells = new Set<string>();
		for (const space of BOARD) {
			expect(space.row).toBeGreaterThanOrEqual(0);
			expect(space.row).toBeLessThan(GRID_SIZE);
			expect(space.col).toBeGreaterThanOrEqual(0);
			expect(space.col).toBeLessThan(GRID_SIZE);
			expect(
				space.row === 0 ||
					space.row === GRID_SIZE - 1 ||
					space.col === 0 ||
					space.col === GRID_SIZE - 1,
			).toBe(true);
			cells.add(`${space.row},${space.col}`);
		}
		expect(cells.size).toBe(BOARD_SIZE);
	});

	it("anchors the corners and special spaces", () => {
		expect(BOARD[EARTH_INDEX]).toMatchObject({
			name: "Earth",
			kind: "corner",
			corner: "earth",
			row: 7,
			col: 7,
		});
		expect(BOARD[WORMHOLE_ALPHA_INDEX]).toMatchObject({
			name: "Wormhole Alpha",
			kind: "corner",
			corner: "wormhole-alpha",
			row: 7,
			col: 0,
			warpTarget: WORMHOLE_BETA_INDEX,
		});
		expect(BOARD[BLACK_HOLE_INDEX]).toMatchObject({
			name: "Black Hole",
			kind: "corner",
			corner: "black-hole",
			row: 0,
			col: 0,
		});
		expect(BOARD[WORMHOLE_BETA_INDEX]).toMatchObject({
			name: "Wormhole Beta",
			kind: "corner",
			corner: "wormhole-beta",
			row: 0,
			col: 7,
			warpTarget: WORMHOLE_ALPHA_INDEX,
		});
		expect(BOARD[THE_MOON_INDEX]).toMatchObject({
			name: "The Moon",
			kind: "property",
			group: "home-orbit",
		});
	});

	it("moves clockwise around the perimeter from Earth", () => {
		expect(perimeterCoordinate(0)).toEqual({ row: 7, col: 7 });
		expect(perimeterCoordinate(1)).toEqual({ row: 7, col: 6 });
		expect(perimeterCoordinate(7)).toEqual({ row: 7, col: 0 });
		expect(perimeterCoordinate(8)).toEqual({ row: 6, col: 0 });
		expect(perimeterCoordinate(14)).toEqual({ row: 0, col: 0 });
		expect(perimeterCoordinate(15)).toEqual({ row: 0, col: 1 });
		expect(perimeterCoordinate(21)).toEqual({ row: 0, col: 7 });
		expect(perimeterCoordinate(22)).toEqual({ row: 1, col: 7 });
		expect(perimeterCoordinate(27)).toEqual({ row: 6, col: 7 });
		expect(() => perimeterCoordinate(28)).toThrow(RangeError);
	});

	it("has 16 properties in 8 complete pairs, 4 galaxies, and 4 card spaces", () => {
		const properties = BOARD.filter((space) => space.kind === "property");
		const galaxies = BOARD.filter((space) => space.kind === "galaxy");
		const cards = BOARD.filter((space) => space.kind === "card");

		expect(properties).toHaveLength(16);
		expect(galaxies).toHaveLength(4);
		expect(cards).toHaveLength(4);
		expect(COLOR_GROUPS).toHaveLength(8);

		for (const group of COLOR_GROUPS) {
			const members = BOARD.filter(
				(space) => space.kind === "property" && space.group === group.id,
			);
			expect(members.map((space) => space.index)).toEqual([...group.spaceIndices]);
			for (const member of members) {
				if (member.kind !== "property") throw new Error("unreachable");
				expect(member.basePrice).toBeGreaterThan(0);
				expect(member.baseRent).toBe(member.rentTiers[0]);
				expect(member.rentTiers).toHaveLength(5);
				expect(member.upgradeCost).toBeGreaterThan(0);
				for (let i = 1; i < member.rentTiers.length; i++) {
					expect(member.rentTiers[i]).toBeGreaterThan(member.rentTiers[i - 1]);
				}
			}
		}

		for (const galaxy of galaxies) {
			if (galaxy.kind !== "galaxy") throw new Error("unreachable");
			expect(galaxy.basePrice).toBeGreaterThan(0);
			expect(galaxy.rentByGalaxyCount).toEqual([25, 50, 100, 200]);
		}

		expect(
			cards.filter((card) => card.kind === "card" && card.deck === "cosmic-anomaly"),
		).toHaveLength(2);
		expect(
			cards.filter((card) => card.kind === "card" && card.deck === "subspace-transmission"),
		).toHaveLength(2);
	});

	it("normalizes negative indices when reading spaces", () => {
		expect(getSpace(-1).index).toBe(27);
		expect(getSpace(28).index).toBe(0);
	});
});
