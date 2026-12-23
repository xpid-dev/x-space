import { describe, expect, it } from "vitest";
import { BOARD, BOARD_SIZE, COLOR_GROUP_ORDER, CORNER_INDICES, isCorner, spaceAt } from "./board";
import type { CardSpace, ColorGroupId, PropertySpace, Space } from "./types";

function properties(): PropertySpace[] {
	return BOARD.filter((s): s is PropertySpace => s.kind === "property");
}

function cards(): CardSpace[] {
	return BOARD.filter((s): s is CardSpace => s.kind === "card");
}

/** Board names carry U+00AD soft-hyphen break hints for narrow tiles; strip
 *  them so assertions read the plain player-facing name. */
function plain(name: string): string {
	return name.replaceAll("\u00AD", "");
}

describe("board invariants", () => {
	it("has exactly 28 uniquely-indexed spaces in ring order", () => {
		expect(BOARD).toHaveLength(BOARD_SIZE);
		BOARD.forEach((space, i) => {
			expect(space.index).toBe(i);
		});
	});

	it("pins corners exactly at 0/7/14/21, derived from ring position", () => {
		const corners = BOARD.filter((s) => isCorner(s.index)).map((s) => s.index);
		expect(corners).toEqual([...CORNER_INDICES]);
		expect(isCorner(0)).toBe(true);
		expect(isCorner(7)).toBe(true);
		expect(isCorner(14)).toBe(true);
		expect(isCorner(21)).toBe(true);
		expect(isCorner(1)).toBe(false);
		expect(isCorner(27)).toBe(false);
		// Corner identity is positional: wormholes/black hole are corners too.
		expect(BOARD[7].kind).toBe("wormhole");
		expect(BOARD[14].kind).toBe("blackhole");
		expect(BOARD[21].kind).toBe("wormhole");
	});

	it("names the canonical spaces", () => {
		expect(spaceAt(0).name).toBe("Earth");
		expect(plain(spaceAt(7).name)).toBe("Wormhole Alpha");
		expect(spaceAt(14).name).toBe("Black Hole");
		expect(plain(spaceAt(21).name)).toBe("Wormhole Beta");
		expect(spaceAt(27).name).toBe("The Moon");
		expect(BOARD[0].kind).toBe("earth");
	});

	it("holds 16 properties forming 8 symmetrical color pairs", () => {
		const props = properties();
		expect(props).toHaveLength(16);
		const byGroup = new Map<ColorGroupId, PropertySpace[]>();
		for (const p of props) {
			const group = byGroup.get(p.colorGroup) ?? [];
			group.push(p);
			byGroup.set(p.colorGroup, group);
		}
		expect([...byGroup.keys()].sort()).toEqual([...COLOR_GROUP_ORDER].sort());
		for (const group of byGroup.values()) {
			expect(group).toHaveLength(2);
		}
		// The Moon is the prime real estate of the Home Orbit pair.
		const home = byGroup.get("homeOrbit");
		expect(home?.map((p) => p.name)).toEqual(["Orbital Gateway", "The Moon"]);
		expect(spaceAt(27).name).toBe("The Moon");
	});

	it("prices and rent tiers are sane on every property", () => {
		for (const p of properties()) {
			expect(p.price).toBeGreaterThan(0);
			expect(p.rentTiers).toHaveLength(4);
			const ascending = [...p.rentTiers].sort((a, b) => a - b);
			expect(p.rentTiers).toEqual(ascending);
			expect(p.rentTiers[0]).toBeGreaterThan(0);
		}
		// The Moon outranks every other property.
		const moon = BOARD[27] as PropertySpace;
		expect(moon.price).toBe(Math.max(...properties().map((p) => p.price)));
	});

	it("holds 4 galaxies and 4 card spaces (2 per deck)", () => {
		const galaxies = BOARD.filter((s) => s.kind === "galaxy");
		expect(galaxies.map((g) => plain(g.name))).toEqual([
			"Andromeda",
			"Whirlpool",
			"Sombrero",
			"Triangulum",
		]);
		const cardSpaces = cards();
		expect(cardSpaces).toHaveLength(4);
		expect(cardSpaces.filter((c) => c.deck === "cosmicAnomaly")).toHaveLength(2);
		expect(cardSpaces.filter((c) => c.deck === "subspaceTransmission")).toHaveLength(2);
		expect(cardSpaces.map((c) => plain(c.name))).toEqual([
			"Cosmic Anomaly",
			"Subspace Transmission",
			"Cosmic Anomaly",
			"Subspace Transmission",
		]);
	});

	it("follows the per-side rhythm: pair → galaxy → card → pair", () => {
		// Sides between corners: 1–6, 8–13, 15–20, 22–27.
		for (const start of [1, 8, 15, 22]) {
			const side = BOARD.slice(start, start + 6).map((s) => s.kind);
			expect(side).toEqual(["property", "property", "galaxy", "card", "property", "property"]);
		}
	});

	it("spaceAt throws for out-of-range indices", () => {
		expect(() => spaceAt(28)).toThrow();
		expect(() => spaceAt(-1)).toThrow();
	});

	it("board is frozen against mutation", () => {
		expect(Object.isFrozen(BOARD)).toBe(true);
		const space: Space = BOARD[1];
		expect(space.index).toBe(1);
	});
});
