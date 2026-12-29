import { describe, expect, it } from "vitest";
import {
	cappedDpr,
	createNebulae,
	createStars,
	starAlpha,
	starBudget,
	stepStars,
} from "./starfield";

describe("starfield", () => {
	it("is deterministic for a given seed and count", () => {
		expect(createStars(42, 20, 800, 600)).toEqual(createStars(42, 20, 800, 600));
		expect(createStars(42, 20, 800, 600)).not.toEqual(createStars(43, 20, 800, 600));
	});
	it("keeps every star inside the unit square", () => {
		for (const star of createStars(7, 100, 390, 844)) {
			expect(star.x).toBeGreaterThanOrEqual(0);
			expect(star.x).toBeLessThan(1);
			expect(star.y).toBeGreaterThanOrEqual(0);
			expect(star.y).toBeLessThan(1);
			expect(star.depth).toBeGreaterThanOrEqual(0);
			expect(star.depth).toBeLessThan(1);
		}
	});
	it("drifts stars downward with parallax and wraps at the edge", () => {
		const stars = [{ x: 0.5, y: 0.99, depth: 1, phase: 0, speed: 1 }];
		const stepped = stepStars(stars, 1);
		expect(stepped[0]?.y).toBeLessThan(0.1);
		const far = stepStars([{ x: 0.5, y: 0, depth: 0, phase: 0, speed: 1 }], 1);
		const near = stepStars([{ x: 0.5, y: 0, depth: 1, phase: 0, speed: 1 }], 1);
		expect(near[0]?.y ?? 0).toBeGreaterThan(far[0]?.y ?? 0);
		expect(stepStars(stars, 0)).toEqual(stars);
	});
	it("caps DPR at 2 and guards non-finite values", () => {
		expect(cappedDpr(3)).toBe(2);
		expect(cappedDpr(1.5)).toBe(1.5);
		expect(cappedDpr(Number.NaN)).toBe(1);
		expect(cappedDpr(0)).toBe(1);
	});
	it("scales the star budget with cores and area, never above the cap", () => {
		expect(starBudget(2, 1440, 900)).toBeLessThan(starBudget(8, 1440, 900));
		expect(starBudget(16, 4000, 4000)).toBeLessThanOrEqual(280);
		expect(starBudget(1, 100, 100)).toBeGreaterThanOrEqual(40);
	});
	it("produces bounded nebulae and alpha in range", () => {
		for (const nebula of createNebulae(3)) {
			expect(nebula.x).toBeGreaterThanOrEqual(0.15);
			expect(nebula.x).toBeLessThanOrEqual(0.85);
			expect(nebula.hue).toBeGreaterThanOrEqual(190);
			expect(nebula.hue).toBeLessThanOrEqual(300);
		}
		for (const star of createStars(9, 30, 800, 600)) {
			expect(starAlpha(star, 1.25)).toBeGreaterThanOrEqual(0);
			expect(starAlpha(star, 1.25)).toBeLessThanOrEqual(1);
		}
	});
});
