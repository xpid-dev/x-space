import { describe, expect, it } from "vitest";
import { SPACES } from "./board";

describe("SPACES", () => {
	it("has 28 spaces with index === position", () => {
		expect(SPACES).toHaveLength(28);
		SPACES.forEach((space, i) => {
			expect(space.index).toBe(i);
		});
	});

	it("places the four corners at 0/7/14/21", () => {
		expect(SPACES[0]).toMatchObject({ kind: "corner", name: "Earth", corner: "earth" });
		expect(SPACES[7]).toMatchObject({
			kind: "corner",
			name: "Wormhole Alpha",
			corner: "wormhole-alpha",
		});
		expect(SPACES[14]).toMatchObject({ kind: "corner", name: "Black Hole", corner: "black-hole" });
		expect(SPACES[21]).toMatchObject({
			kind: "corner",
			name: "Wormhole Beta",
			corner: "wormhole-beta",
		});
	});

	it("ends the ring at The Moon (27)", () => {
		expect(SPACES[27]).toMatchObject({ kind: "property", name: "The Moon", group: "home-orbit" });
	});

	it("has 16 properties in 8 pairs with ascending prices and 4 rent tiers", () => {
		const properties = SPACES.filter(
			(s): s is Extract<typeof s, { kind: "property" }> => s.kind === "property",
		);
		expect(properties).toHaveLength(16);
		for (const group of new Set(properties.map((p) => p.group))) {
			const pair = properties.filter((p) => p.group === group);
			expect(pair).toHaveLength(2);
			const first = pair[0];
			const second = pair[1];
			if (first !== undefined && second !== undefined) {
				expect(second.price).toBeGreaterThan(first.price);
			}
		}
		for (const p of properties) expect(p.rent).toHaveLength(4);
	});

	it("has 4 galaxies in order and 2 anomaly + 2 subspace cards", () => {
		const galaxies = SPACES.filter((s) => s.kind === "galaxy").map((g) => g.name);
		expect(galaxies).toEqual(["Andromeda", "Whirlpool", "Sombrero", "Triangulum"]);
		expect(SPACES.filter((s) => s.kind === "card" && s.deck === "anomaly")).toHaveLength(2);
		expect(SPACES.filter((s) => s.kind === "card" && s.deck === "subspace")).toHaveLength(2);
	});
});
