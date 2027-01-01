import { describe, expect, it } from "vitest";
import { makeDiceRng, parseDiceQueue, pickGeometry, ringPosition } from "./board-geometry.js";

describe("pickGeometry", () => {
	it("adapts to aspect ratio with W + H = 16", () => {
		expect(pickGeometry(1440, 900)).toEqual({ W: 10, H: 6 });
		expect(pickGeometry(800, 800)).toEqual({ W: 8, H: 8 });
		expect(pickGeometry(390, 844)).toEqual({ W: 6, H: 10 });
		expect(pickGeometry(768, 1024)).toEqual({ W: 6, H: 10 });
	});
});

describe("ringPosition", () => {
	it("places all 28 indices uniquely on the perimeter", () => {
		for (const { W, H } of [
			{ W: 10, H: 6 },
			{ W: 8, H: 8 },
			{ W: 6, H: 10 },
		]) {
			const seen = new Set<string>();
			for (let i = 0; i < 28; i++) {
				const { x, y } = ringPosition(i, W, H);
				expect(x >= 0 && x < W && y >= 0 && y < H).toBe(true);
				expect(x === 0 || y === 0 || x === W - 1 || y === H - 1).toBe(true);
				seen.add(`${x},${y}`);
			}
			expect(seen.size).toBe(28);
		}
	});
	it("puts corners on grid corners for 8x8", () => {
		expect(ringPosition(0, 8, 8)).toEqual({ x: 7, y: 7 });
		expect(ringPosition(7, 8, 8)).toEqual({ x: 0, y: 7 });
		expect(ringPosition(14, 8, 8)).toEqual({ x: 0, y: 0 });
		expect(ringPosition(21, 8, 8)).toEqual({ x: 7, y: 0 });
	});
});

describe("dice seam", () => {
	it("parses valid faces and drops invalid ones", () => {
		expect(parseDiceQueue("?dice=3,4,0,7,x,2")).toEqual([3, 4, 2]);
		expect(parseDiceQueue("?dice=")).toEqual([]);
		expect(parseDiceQueue("")).toEqual([]);
	});
	it("consumes the queue in order then falls back", () => {
		const rng = makeDiceRng([6, 1]);
		expect(1 + Math.floor(rng() * 6)).toBe(6);
		expect(1 + Math.floor(rng() * 6)).toBe(1);
		const fallback = rng();
		expect(fallback >= 0 && fallback < 1).toBe(true);
	});
});
