import { describe, expect, it } from "vitest";
import { ringXY } from "./ring";

describe("ringXY", () => {
	it("maps every space to a distinct perimeter cell of the 8×8 grid", () => {
		const cells = Array.from({ length: 28 }, (_, i) => ringXY(i));
		expect(new Set(cells.map((c) => `${c.x},${c.y}`)).size).toBe(28);
		for (const { x, y } of cells) {
			expect(x).toBeGreaterThanOrEqual(0);
			expect(x).toBeLessThan(8);
			expect(y).toBeGreaterThanOrEqual(0);
			expect(y).toBeLessThan(8);
			expect(x === 0 || x === 7 || y === 0 || y === 7).toBe(true);
		}
	});

	it("places corners at 0, 7, 14 and 21", () => {
		expect(ringXY(0)).toEqual({ x: 7, y: 7 });
		expect(ringXY(7)).toEqual({ x: 0, y: 7 });
		expect(ringXY(14)).toEqual({ x: 0, y: 0 });
		expect(ringXY(21)).toEqual({ x: 7, y: 0 });
	});

	it("keeps Europa (13) in its own cell between Jupiter (12) and Black Hole (14)", () => {
		expect(ringXY(12)).toEqual({ x: 0, y: 2 });
		expect(ringXY(13)).toEqual({ x: 0, y: 1 });
		expect(ringXY(14)).toEqual({ x: 0, y: 0 });
		expect(ringXY(13)).not.toEqual(ringXY(14));
	});

	it("walks the perimeter one cell per step, clockwise, wrapping 27 → 0", () => {
		for (let i = 0; i < 28; i++) {
			const a = ringXY(i);
			const b = ringXY((i + 1) % 28);
			expect(Math.abs(a.x - b.x) + Math.abs(a.y - b.y)).toBe(1);
		}
	});

	it("rejects out-of-range indices", () => {
		expect(() => ringXY(-1)).toThrow(RangeError);
		expect(() => ringXY(28)).toThrow(RangeError);
		expect(() => ringXY(1.5)).toThrow(RangeError);
	});
});
