import { describe, expect, it } from "vitest";
import { BOARD } from "$lib/engine/board";
import { MOBILE_COLUMNS, MOBILE_ROWS, mobileCoordinate } from "./geometry";

describe("mobile board geometry", () => {
	it("uses a complete, adjacent 2 × 14 ring with readable plate dimensions", () => {
		expect(MOBILE_COLUMNS).toBe(2);
		expect(MOBILE_ROWS).toBe(14);
		const coordinates = BOARD.map((space) => mobileCoordinate(space.index));
		expect(
			new Set(coordinates.map((coordinate) => `${coordinate.col},${coordinate.row}`)).size,
		).toBe(28);
		for (const [index, coordinate] of coordinates.entries()) {
			const next = coordinates[(index + 1) % coordinates.length];
			expect(next).toBeDefined();
			if (!next) continue;
			expect(Math.abs(coordinate.col - next.col) + Math.abs(coordinate.row - next.row)).toBe(1);
		}
		expect(mobileCoordinate(0)).toEqual({ col: 1, row: 13 });
		expect(mobileCoordinate(14)).toEqual({ col: 0, row: 0 });
	});
});
