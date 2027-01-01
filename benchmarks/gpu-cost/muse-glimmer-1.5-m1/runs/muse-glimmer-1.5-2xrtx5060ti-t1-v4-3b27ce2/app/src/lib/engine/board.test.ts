import { describe, expect, it } from "vitest";
import { BOARD, getSpace } from "./board";

describe("board", () => {
	it("has exactly 28 spaces in ring order", () => {
		expect(BOARD).toHaveLength(28);
		for (const [i, space] of BOARD.entries()) expect(space.index).toBe(i);
	});

	it("places corners at 0, 7, 14, 21", () => {
		expect(getSpace(0)).toMatchObject({ kind: "corner", name: "Earth", corner: "earth" });
		expect(getSpace(7)).toMatchObject({ kind: "corner", name: "Wormhole Alpha" });
		expect(getSpace(14)).toMatchObject({ kind: "corner", name: "Black Hole" });
		expect(getSpace(21)).toMatchObject({ kind: "corner", name: "Wormhole Beta" });
	});

	it("has 16 properties in 8 pairs with 5 rent tiers each", () => {
		const props = BOARD.filter(
			(s): s is Extract<typeof s, { kind: "property" }> => s.kind === "property",
		);
		expect(props).toHaveLength(16);
		const pairCounts = new Map<string, number>();
		for (const p of props) {
			expect(p.rentTiers).toHaveLength(5);
			expect(p.price).toBeGreaterThan(0);
			const starbase = p.rentTiers[4];
			expect(p.rentTiers[0]).toBeLessThan(starbase);
			pairCounts.set(p.pairId, (pairCounts.get(p.pairId) ?? 0) + 1);
		}
		expect([...pairCounts.values()]).toEqual([2, 2, 2, 2, 2, 2, 2, 2]);
		expect(getSpace(27)).toMatchObject({ kind: "property", name: "The Moon" });
	});

	it("has 4 galaxies and 2 of each card deck", () => {
		expect(BOARD.filter((s) => s.kind === "galaxy")).toHaveLength(4);
		expect(BOARD.filter((s) => s.kind === "card" && s.deck === "anomaly")).toHaveLength(2);
		expect(BOARD.filter((s) => s.kind === "card" && s.deck === "subspace")).toHaveLength(2);
	});

	it("getSpace rejects out-of-range indices", () => {
		expect(() => getSpace(-1)).toThrow(RangeError);
		expect(() => getSpace(28)).toThrow(RangeError);
	});
});
