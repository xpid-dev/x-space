import { describe, expect, it } from "vitest";
import { BOARD } from "$lib/engine/board";
import { boardCoordinate, mobileBoardCoordinate, warpGeometryFor } from "./geometry";

describe("board perimeter geometry", () => {
	it("keeps all 28 ring steps on adjacent perimeter cells", () => {
		const coordinates = BOARD.map((space) => boardCoordinate(space.index));
		expect(new Set(coordinates.map((point) => `${point.column}:${point.row}`)).size).toBe(28);
		for (let index = 0; index < coordinates.length; index += 1) {
			const current = coordinates[index];
			const next = coordinates[(index + 1) % coordinates.length];
			if (!current || !next) throw new Error("Missing perimeter coordinate");
			const distance = Math.abs(current.column - next.column) + Math.abs(current.row - next.row);
			expect(distance).toBe(1);
		}
		expect(boardCoordinate(0)).toEqual({ column: 8, row: 8 });
		expect(boardCoordinate(7)).toEqual({ column: 1, row: 8 });
		expect(boardCoordinate(14)).toEqual({ column: 1, row: 1 });
		expect(boardCoordinate(21)).toEqual({ column: 8, row: 1 });
	});

	it("uses an adjacent hollow perimeter on phones", () => {
		const coordinates = BOARD.map((space) => mobileBoardCoordinate(space.index));
		expect(new Set(coordinates.map((point) => `${point.column}:${point.row}`)).size).toBe(28);
		for (let index = 0; index < coordinates.length; index += 1) {
			const current = coordinates[index];
			const next = coordinates[(index + 1) % coordinates.length];
			if (!current || !next) throw new Error("Missing mobile perimeter coordinate");
			expect(Math.abs(current.column - next.column) + Math.abs(current.row - next.row)).toBe(1);
		}
		expect(mobileBoardCoordinate(0)).toEqual({ column: 4, row: 12 });
		expect(mobileBoardCoordinate(14)).toEqual({ column: 1, row: 1 });
	});

	it("anchors warp vectors and viewports to receipt endpoints in both layouts", () => {
		const warp = { from: 7, to: 21 };
		expect(warpGeometryFor(warp)).toEqual({
			from: { x: 50, y: 750 },
			to: { x: 750, y: 50 },
			viewBox: "0 0 800 800",
		});

		const mobile = warpGeometryFor(warp, true);
		expect(mobile).toEqual({
			from: { x: 50, y: 750 },
			to: { x: 350, y: 450 },
			viewBox: "0 0 400 1200",
		});
		const [, , width, height] = mobile.viewBox.split(" ").map(Number);
		if (!width || !height) throw new Error("Invalid mobile warp viewport");
		expect(mobile.from.x / width).toBe(0.125);
		expect(mobile.from.y / height).toBe(0.625);
		expect(mobile.to.x / width).toBe(0.875);
		expect(mobile.to.y / height).toBe(0.375);
	});
});
