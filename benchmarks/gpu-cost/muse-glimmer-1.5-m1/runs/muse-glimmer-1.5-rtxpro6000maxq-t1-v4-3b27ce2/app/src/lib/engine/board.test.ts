import { describe, expect, it } from "vitest";
import { BOARD } from "./board.js";

describe("BOARD", () => {
	it("has exactly 28 spaces indexed 0–27 in ring order", () => {
		expect(BOARD).toHaveLength(28);
		for (const [i, space] of BOARD.entries()) expect(space.index).toBe(i);
	});

	it("places the four corners at 0, 7, 14 and 21", () => {
		expect(BOARD[0]).toMatchObject({ kind: "corner", corner: "earth", name: "Earth" });
		expect(BOARD[7]).toMatchObject({
			kind: "corner",
			corner: "wormhole-alpha",
			name: "Wormhole Alpha",
		});
		expect(BOARD[14]).toMatchObject({
			kind: "corner",
			corner: "black-hole",
			name: "Black Hole",
		});
		expect(BOARD[21]).toMatchObject({
			kind: "corner",
			corner: "wormhole-beta",
			name: "Wormhole Beta",
		});
	});

	it("ends at The Moon (27) and names the property ring in order", () => {
		expect(BOARD[27]).toMatchObject({ name: "The Moon", price: 400 });
		const names = BOARD.filter((s) => s.kind === "property").map((s) => s.name);
		expect(names).toEqual([
			"Mercury",
			"Venus",
			"Mars",
			"Phobos",
			"Ceres",
			"Vesta",
			"Jupiter",
			"Europa",
			"Saturn",
			"Titan",
			"Uranus",
			"Neptune",
			"Pluto",
			"Eris",
			"Orbital Gateway",
			"The Moon",
		]);
	});

	it("has 16 properties in 8 pairs, 4 galaxies and 4 card spaces", () => {
		expect(BOARD.filter((s) => s.kind === "property")).toHaveLength(16);
		expect(BOARD.filter((s) => s.kind === "galaxy").map((s) => s.name)).toEqual([
			"Andromeda",
			"Whirlpool",
			"Sombrero",
			"Triangulum",
		]);
		expect(BOARD.filter((s) => s.kind === "card")).toHaveLength(4);
		expect(BOARD[4]).toMatchObject({ kind: "card", deck: "anomaly" });
		expect(BOARD[11]).toMatchObject({ kind: "card", deck: "subspace" });
		expect(BOARD[18]).toMatchObject({ kind: "card", deck: "anomaly" });
		expect(BOARD[25]).toMatchObject({ kind: "card", deck: "subspace" });
	});

	it("every purchasable space has a positive price and monotonic rent tiers", () => {
		for (const space of BOARD) {
			if (space.kind !== "property" && space.kind !== "galaxy") continue;
			expect(space.price).toBeGreaterThan(0);
			for (let i = 1; i < space.rentTiers.length; i++) {
				expect(space.rentTiers[i]).toBeGreaterThan(space.rentTiers[i - 1] ?? 0);
			}
		}
	});

	it("pairs share a group and sector token, with ascending prices", () => {
		const properties = BOARD.filter((s) => s.kind === "property");
		for (let i = 0; i < properties.length; i += 2) {
			const a = properties[i];
			const b = properties[i + 1];
			if (!a || !b) throw new Error("missing pair");
			expect(a.groupId).toBe(b.groupId);
			expect(a.sectorToken).toBe(b.sectorToken);
			expect(b.price).toBeGreaterThan(a.price);
		}
	});
});
