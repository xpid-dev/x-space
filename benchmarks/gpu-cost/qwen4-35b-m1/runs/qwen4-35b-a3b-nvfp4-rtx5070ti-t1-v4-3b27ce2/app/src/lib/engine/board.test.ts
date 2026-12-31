import { describe, expect, it } from "vitest";
import { advance, BOARD, spaceAt } from "./board";
import type { CardSpace, CornerSpace, GalaxySpace, PropertySpace, SectorId, Space } from "./types";

const SECTORS: readonly SectorId[] = [
	"inner-rock",
	"red-frontier",
	"asteroid-belt",
	"jovian-system",
	"ringed-sector",
	"ice-giants",
	"kuiper-edge",
	"home-orbit",
];

describe("board ring composition (pinned invariants)", () => {
	it("has exactly 28 spaces with ring indices 0–27", () => {
		expect(BOARD).toHaveLength(28);
		for (let i = 0; i < BOARD.length; i += 1) {
			expect(BOARD[i]?.index).toBe(i);
		}
	});

	it("pins the four corners", () => {
		const corners: CornerSpace[] = [0, 7, 14, 21].map((i) => {
			const space = spaceAt(i);
			expect(space.kind).not.toBe("property");
			return space as CornerSpace;
		});
		expect(corners.map((c) => c.kind)).toEqual(["earth", "wormhole", "blackhole", "wormhole"]);
		expect(corners.map((c) => c.name)).toEqual([
			"Earth (GO)",
			"Wormhole Alpha",
			"Black Hole",
			"Wormhole Beta",
		]);
	});

	it("has 16 properties covering the 8 sector pairs", () => {
		const properties = BOARD.filter((s): s is PropertySpace => s.kind === "property");
		expect(properties).toHaveLength(16);
		for (const sector of SECTORS) {
			const pair = properties.filter((p) => p.sector === sector);
			expect(pair, `sector ${sector} must hold a pair`).toHaveLength(2);
			if (sector !== "home-orbit") {
				// Monopoly convention: pair-mates share a price (Home Orbit is the
				// deliberate Boardwalk-style premium exception, asserted below).
				expect(pair[0]?.price).toBe(pair[1]?.price);
			}
		}
		// Home Orbit is the prime-real-estate pair: Moon is the boardwalk.
		const moon = properties.find((p) => p.name === "The Moon");
		const gateway = properties.find((p) => p.name === "Orbital Gateway");
		expect(moon?.sector).toBe("home-orbit");
		expect(moon?.price).toBe(400);
		expect(moon && gateway && moon.price > gateway.price).toBe(true);
	});

	it("gives every property a positive price and a 5-step rent ladder", () => {
		for (const space of BOARD) {
			if (space.kind !== "property") continue;
			expect(space.price).toBeGreaterThan(0);
			expect(space.rentTiers).toHaveLength(5);
			for (let tier = 1; tier < space.rentTiers.length; tier += 1) {
				expect(space.rentTiers[tier]).toBeGreaterThan(space.rentTiers[tier - 1] ?? 0);
			}
		}
	});

	it("pins the 4 galaxies and their owned-count rent ladders", () => {
		const galaxies = BOARD.filter((s): s is GalaxySpace => s.kind === "galaxy");
		expect(galaxies.map((g) => g.index)).toEqual([3, 10, 17, 24]);
		expect(galaxies.map((g) => g.name)).toEqual([
			"Andromeda",
			"Whirlpool",
			"Sombrero",
			"Triangulum",
		]);
		for (const galaxy of galaxies) {
			expect(galaxy.rentTiers).toHaveLength(4);
			expect(galaxy.price).toBeGreaterThan(0);
		}
	});

	it("pins the 4 card spaces: 2 Cosmic Anomaly + 2 Subspace Transmission", () => {
		const cards = BOARD.filter((s): s is CardSpace => s.kind === "card");
		expect(cards.map((c) => c.index)).toEqual([4, 11, 18, 25]);
		expect(cards.filter((c) => c.deck === "cosmic-anomaly")).toHaveLength(2);
		expect(cards.filter((c) => c.deck === "subspace-transmission")).toHaveLength(2);
	});

	it("follows the 2-property → Galaxy → Card → 2-property rhythm on every side", () => {
		const sides = [BOARD.slice(1, 7), BOARD.slice(8, 14), BOARD.slice(15, 21), BOARD.slice(22, 28)];
		for (const side of sides) {
			expect(side.map((s) => s.kind)).toEqual([
				"property",
				"property",
				"galaxy",
				"card",
				"property",
				"property",
			]);
		}
	});

	it("advances clockwise with wrap-around", () => {
		expect(advance(26, 4)).toBe(2);
		expect(advance(27, 1)).toBe(0);
		expect(advance(0, 7)).toBe(7);
		expect(advance(21, 14)).toBe(7);
		expect(advance(7, 14)).toBe(21);
	});

	it("spaceAt returns the ring space and rejects out-of-range indices", () => {
		expect(spaceAt(0).name).toBe("Earth (GO)");
		expect(() => spaceAt(28)).toThrow();
	});

	it("keeps every space kind within the discriminated union", () => {
		const validKinds = new Set<Space["kind"]>([
			"earth",
			"wormhole",
			"blackhole",
			"property",
			"galaxy",
			"card",
		]);
		for (const space of BOARD) {
			expect(validKinds.has(space.kind)).toBe(true);
		}
	});
});
