import { describe, expect, it } from "vitest";
import { BOARD, spaceAt } from "./board";
import { BLACK_HOLE_INDEX, WORMHOLE_ALPHA_INDEX, WORMHOLE_BETA_INDEX } from "./game";
import { BOARD_SIZE } from "./types";

describe("board data", () => {
	it("has exactly 28 uniquely-indexed spaces", () => {
		expect(BOARD).toHaveLength(BOARD_SIZE);
		expect(BOARD.map((s) => s.index)).toEqual(Array.from({ length: BOARD_SIZE }, (_, i) => i));
	});

	it("fixes corners at 0, 7, 14 and 21 with the canonical mechanics", () => {
		expect(spaceAt(0).name).toBe("Earth");
		expect(spaceAt(0).kind).toBe("corner");
		expect(spaceAt(WORMHOLE_ALPHA_INDEX).name).toBe("Wormhole Alpha");
		expect(spaceAt(BLACK_HOLE_INDEX).name).toBe("Black Hole");
		expect(spaceAt(WORMHOLE_BETA_INDEX).name).toBe("Wormhole Beta");
		const corners = BOARD.filter((s) => s.kind === "corner").map((s) => s.index);
		expect(corners).toEqual([0, 7, 14, 21]);
	});

	it("follows the 2-pair → galaxy → card → 2-pair rhythm on every side", () => {
		for (const start of [1, 8, 15, 22]) {
			const side = BOARD.slice(start, start + 6);
			expect(side.map((s) => s.kind)).toEqual([
				"property",
				"property",
				"galaxy",
				"card",
				"property",
				"property",
			]);
			// Each pair shares one color group; pairs differ from each other.
			const [a, b, , , c, d] = side;
			if (
				a.kind === "property" &&
				b.kind === "property" &&
				c.kind === "property" &&
				d.kind === "property"
			) {
				expect(a.colorGroup).toBe(b.colorGroup);
				expect(c.colorGroup).toBe(d.colorGroup);
				expect(a.colorGroup).not.toBe(c.colorGroup);
			} else {
				throw new Error("unexpected side composition");
			}
		}
	});

	it("prices 16 properties with five ascending rent tiers and 4 galaxies without tiers", () => {
		const properties = BOARD.filter((s) => s.kind === "property");
		const galaxies = BOARD.filter((s) => s.kind === "galaxy");
		const cards = BOARD.filter((s) => s.kind === "card");
		expect(properties).toHaveLength(16);
		expect(galaxies).toHaveLength(4);
		expect(cards).toHaveLength(4);
		const colorGroups = new Set(properties.map((s) => (s.kind === "property" ? s.colorGroup : "")));
		expect(colorGroups.size).toBe(8);
		for (const space of properties) {
			expect(space.price).toBeGreaterThan(0);
			expect(space.rentTiers).toHaveLength(5);
			expect([...space.rentTiers].every((tier) => tier > 0)).toBe(true);
			// Tiers ascend per build state: base < 1 < 2 < 3 outposts < starbase.
			for (let i = 1; i < 5; i += 1) {
				expect(space.rentTiers[i]).toBeGreaterThan(space.rentTiers[i - 1]);
			}
		}
		// Galaxy rent scales by count owned (economy.ts), so galaxies carry no tiers.
		for (const space of galaxies) {
			expect(space.price).toBeGreaterThan(0);
			expect("rentTiers" in space).toBe(false);
		}
		expect(cards.map((s) => (s.kind === "card" ? s.deck : ""))).toEqual([
			"anomaly",
			"transmission",
			"anomaly",
			"transmission",
		]);
	});

	it("names The Moon as the home-orbit Boardwalk next to Orbital Gateway", () => {
		expect(spaceAt(27).name).toBe("The Moon");
		expect(spaceAt(26).name).toBe("Orbital Gateway");
		expect(spaceAt(27).kind).toBe("property");
	});

	it("wraps lookups modulo the board size", () => {
		expect(spaceAt(28).index).toBe(0);
		expect(spaceAt(-1).index).toBe(27);
	});
});
