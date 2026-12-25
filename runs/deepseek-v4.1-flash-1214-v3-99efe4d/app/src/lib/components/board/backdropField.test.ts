import { describe, expect, it } from "vitest";
import {
	createBackdropField,
	DEFAULT_BACKDROP_SEED,
	pointerParallax,
	STAR_COLORS,
	STAR_COUNT,
	wrapSpan,
} from "./backdropField";

describe("backdrop field", () => {
	it("is deterministic for a seed and varies across seeds", () => {
		const a = createBackdropField(42, 20);
		const b = createBackdropField(42, 20);
		const c = createBackdropField(43, 20);
		expect(a).toEqual(b);
		expect(a.stars).not.toEqual(c.stars);
		expect(a.stars).toHaveLength(20);
		expect(a.nebula).toHaveLength(4);
	});

	it("keeps normalized stars and nebula inside their ranges", () => {
		const field = createBackdropField();
		expect(field.stars).toHaveLength(STAR_COUNT);
		for (const star of field.stars) {
			expect(star.x).toBeGreaterThanOrEqual(0);
			expect(star.x).toBeLessThanOrEqual(1);
			expect(star.y).toBeGreaterThanOrEqual(0);
			expect(star.y).toBeLessThanOrEqual(1);
			expect(star.depth).toBeGreaterThan(0);
			expect(star.depth).toBeLessThanOrEqual(1);
			expect(star.radius).toBeGreaterThan(0);
			expect(star.alpha).toBeGreaterThan(0);
			expect(star.alpha).toBeLessThanOrEqual(1);
			expect(star.color).toBeGreaterThanOrEqual(0);
			expect(star.color).toBeLessThan(STAR_COLORS.length);
		}
		for (const blob of field.nebula) {
			expect(blob.radius).toBeGreaterThan(0);
			expect(blob.alpha).toBeGreaterThan(0);
			expect(blob.alpha).toBeLessThan(0.2);
		}
		expect(DEFAULT_BACKDROP_SEED).toBeGreaterThan(0);
	});

	it("wraps coordinates and clamps parallax", () => {
		expect(wrapSpan(12, 10)).toBe(2);
		expect(wrapSpan(-3, 10)).toBe(7);
		expect(wrapSpan(5, 0)).toBe(0);
		expect(pointerParallax(50, 25, 100, 100)).toEqual([0, -0.5]);
		expect(pointerParallax(-10, 200, 100, 100)).toEqual([-1, 1]);
		expect(pointerParallax(10, 10, 0, 0)).toEqual([0, 0]);
	});
});
