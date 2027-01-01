import { describe, expect, it } from "vitest";
import { BOARD, BOARD_SIZE, spaceAt } from "./board";

describe("BOARD", () => {
	it("has exactly 28 spaces", () => {
		expect(BOARD).toHaveLength(28);
		expect(BOARD_SIZE).toBe(28);
	});

	it("places corners at 0, 7, 14, 21", () => {
		expect(BOARD[0]).toMatchObject({ kind: "corner", corner: "earth", name: "Earth" });
		expect(BOARD[7]).toMatchObject({ kind: "corner", corner: "wormhole-alpha" });
		expect(BOARD[14]).toMatchObject({ kind: "corner", corner: "black-hole" });
		expect(BOARD[21]).toMatchObject({ kind: "corner", corner: "wormhole-beta" });
		expect(BOARD[27]).toMatchObject({ kind: "property", name: "The Moon", group: "home-orbit" });
	});

	it("follows the 2-property → Galaxy → Card → 2-property rhythm on every side", () => {
		for (const start of [1, 8, 15, 22]) {
			expect(BOARD[start]?.kind).toBe("property");
			expect(BOARD[start + 1]?.kind).toBe("property");
			expect(BOARD[start + 2]?.kind).toBe("galaxy");
			expect(BOARD[start + 3]?.kind).toBe("card");
			expect(BOARD[start + 4]?.kind).toBe("property");
			expect(BOARD[start + 5]?.kind).toBe("property");
		}
	});

	it("has 16 properties in 8 pairs, 4 galaxies, and 4 cards (2 per deck)", () => {
		const properties = BOARD.filter((s) => s.kind === "property");
		expect(properties).toHaveLength(16);
		expect(new Set(properties.map((p) => p.group)).size).toBe(8);
		expect(BOARD.filter((s) => s.kind === "galaxy")).toHaveLength(4);
		expect(BOARD.filter((s) => s.kind === "card" && s.deck === "anomaly")).toHaveLength(2);
		expect(BOARD.filter((s) => s.kind === "card" && s.deck === "subspace")).toHaveLength(2);
	});

	it("keeps prices non-decreasing within each pair and rents strictly increasing", () => {
		for (let i = 0; i < 28; i += 2) {
			const a = BOARD[i];
			const b = BOARD[i + 1];
			if (a?.kind === "property" && b?.kind === "property" && a.group === b.group) {
				expect(b.price).toBeGreaterThanOrEqual(a.price);
			}
		}
		for (const space of BOARD) {
			if (space.kind !== "property") continue;
			expect(space.rent).toHaveLength(5);
			for (let t = 1; t < space.rent.length; t++) {
				expect(space.rent[t]).toBeGreaterThan(space.rent[t - 1] ?? 0);
			}
		}
	});

	it("gives every space a non-empty name", () => {
		for (const space of BOARD) expect(space.name.trim().length).toBeGreaterThan(0);
	});

	it("wraps spaceAt modulo 28", () => {
		expect(spaceAt(28)).toBe(BOARD[0]);
		expect(spaceAt(-1)).toBe(BOARD[27]);
	});
});
