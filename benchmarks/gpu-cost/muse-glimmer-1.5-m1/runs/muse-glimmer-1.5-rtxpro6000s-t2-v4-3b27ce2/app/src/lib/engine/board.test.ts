import { describe, expect, it } from "vitest";
import { BOARD, spaceAt } from "./board.js";
import type { Space } from "./types.js";

function byIndex(i: number): Space {
	return BOARD[i] as Space;
}

describe("board", () => {
	it("has exactly 28 spaces with unique in-range indices in ring order", () => {
		expect(BOARD).toHaveLength(28);
		expect(BOARD.map((s) => s.index)).toEqual(Array.from({ length: 28 }, (_, i) => i));
	});

	it("places the four corners at 0, 7, 14, 21", () => {
		expect(byIndex(0)).toMatchObject({ name: "Earth", kind: "corner", corner: "earth" });
		expect(byIndex(7)).toMatchObject({
			name: "Wormhole Alpha",
			kind: "corner",
			corner: "wormhole-alpha",
		});
		expect(byIndex(14)).toMatchObject({ name: "Black Hole", kind: "corner", corner: "black-hole" });
		expect(byIndex(21)).toMatchObject({
			name: "Wormhole Beta",
			kind: "corner",
			corner: "wormhole-beta",
		});
	});

	it("has 16 properties, 4 galaxies and 4 card spaces", () => {
		expect(BOARD.filter((s) => s.kind === "property")).toHaveLength(16);
		expect(BOARD.filter((s) => s.kind === "galaxy")).toHaveLength(4);
		expect(BOARD.filter((s) => s.kind === "card")).toHaveLength(4);
		expect(BOARD.filter((s) => s.kind === "corner")).toHaveLength(4);
	});

	it("follows the 2-property, galaxy, card rhythm on every side", () => {
		const sides = [
			[1, 2, 3, 4, 5, 6],
			[8, 9, 10, 11, 12, 13],
			[15, 16, 17, 18, 19, 20],
			[22, 23, 24, 25, 26, 27],
		];
		for (const side of sides) {
			expect(side.map((i) => byIndex(i).kind)).toEqual([
				"property",
				"property",
				"galaxy",
				"card",
				"property",
				"property",
			]);
		}
	});

	it("names every named space and puts The Moon at 27", () => {
		const expected: Record<number, string> = {
			1: "Mercury",
			2: "Venus",
			3: "Andromeda",
			5: "Mars",
			6: "Phobos",
			8: "Ceres",
			9: "Vesta",
			10: "Whirlpool",
			12: "Jupiter",
			13: "Europa",
			15: "Saturn",
			16: "Titan",
			17: "Sombrero",
			19: "Uranus",
			20: "Neptune",
			22: "Pluto",
			23: "Eris",
			24: "Triangulum",
			26: "Orbital Gateway",
			27: "The Moon",
		};
		for (const [i, name] of Object.entries(expected)) expect(byIndex(Number(i)).name).toBe(name);
		expect(BOARD.filter((s) => s.kind === "card" && s.deck === "anomaly")).toHaveLength(2);
		expect(BOARD.filter((s) => s.kind === "card" && s.deck === "subspace")).toHaveLength(2);
	});

	it("gives every property a price and 4 ascending rent tiers in its pair group", () => {
		for (const s of BOARD) {
			if (s.kind !== "property") continue;
			expect(s.price).toBeGreaterThan(0);
			expect(s.rent).toHaveLength(4);
			for (let i = 1; i < 4; i++) expect(s.rent[i]).toBeGreaterThan(s.rent[i - 1] as number);
		}
		expect(
			new Set(
				BOARD.filter((s) => s.kind === "property").map((s) => (s as { group: string }).group),
			),
		).toHaveLength(8);
	});

	it("spaceAt returns the space or throws for out-of-range indices", () => {
		expect(spaceAt(27).name).toBe("The Moon");
		expect(() => spaceAt(28)).toThrow(RangeError);
		expect(() => spaceAt(-1)).toThrow(RangeError);
	});
});
