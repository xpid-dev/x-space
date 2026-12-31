import { describe, expect, it } from "vitest";
import { BOARD } from "$lib/engine/board";
import { mobileCoordinates } from "./layout";

describe("mobile board geometry", () => {
	it("keeps every clockwise ring transition on an adjacent perimeter cell", () => {
		const coordinates = mobileCoordinates();
		expect(coordinates).toHaveLength(BOARD.length);
		expect(new Set(coordinates.map(({ column, row }) => `${column}:${row}`)).size).toBe(
			BOARD.length,
		);
		for (let index = 0; index < coordinates.length; index += 1) {
			const current = coordinates[index];
			const next = coordinates[(index + 1) % coordinates.length];
			if (!current || !next) throw new Error("Missing ring coordinate");
			expect(Math.abs(current.column - next.column) + Math.abs(current.row - next.row)).toBe(1);
		}
		expect(
			coordinates.every(({ column, row }) => column >= 1 && column <= 5 && row >= 1 && row <= 7),
		).toBe(true);
	});
});
