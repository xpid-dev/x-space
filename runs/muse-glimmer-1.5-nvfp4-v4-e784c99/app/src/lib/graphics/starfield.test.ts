import { describe, expect, it } from "vitest";
import { generateStars, starAlpha, starPosition, wrap01 } from "./starfield";

describe("starfield", () => {
	it("is deterministic for the same seed", () => {
		expect(generateStars(42)).toEqual(generateStars(42));
		expect(generateStars(42)).not.toEqual(generateStars(7));
	});
	it("orders layers far to near with bounded positions", () => {
		const stars = generateStars();
		expect(stars.length).toBe(260);
		expect(stars.slice(0, 140).every((s) => s.layer === 0)).toBe(true);
		expect(stars.slice(-1)[0]?.layer).toBe(2);
		expect(stars.every((s) => s.x >= 0 && s.x < 1 && s.y >= 0 && s.y < 1)).toBe(true);
	});
	it("drifts and wraps into bounds", () => {
		const star = generateStars()[0];
		expect(star).toBeDefined();
		if (!star) return;
		for (let t = 0; t < 200; t += 7) {
			const p = starPosition(star, t);
			expect(p.y).toBeGreaterThanOrEqual(0);
			expect(p.y).toBeLessThan(1);
		}
		// Stars must stay bright enough to be visible behind the enhanced
		// frame / translucent tiles (QA-1: starfield occluded / too dim).
		let min = 1;
		let max = 0;
		for (let t = 0; t < 40; t += 0.1) {
			const a = starAlpha(star, t);
			min = Math.min(min, a);
			max = Math.max(max, a);
		}
		expect(min).toBeGreaterThanOrEqual(0.14);
		expect(max).toBeLessThanOrEqual(0.96);
		expect(max - min).toBeGreaterThan(0.6); // visible twinkle range
		expect(wrap01(1.25)).toBeCloseTo(0.25);
		expect(wrap01(-0.1)).toBeCloseTo(0.9);
	});
});
