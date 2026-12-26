import { describe, expect, test } from "vitest";
import {
	clampDpr,
	driftPx,
	generateStars,
	MAX_DPR,
	MAX_STARS,
	MIN_STARS,
	starCount,
	twinkleAlpha,
} from "./starfield";

describe("starfield generation", () => {
	test("is deterministic for the same seed and size", () => {
		const a = generateStars(1234, 1280, 800);
		const b = generateStars(1234, 1280, 800);
		expect(a).toEqual(b);
	});

	test("different seeds produce different fields", () => {
		const a = generateStars(1, 800, 600);
		const b = generateStars(2, 800, 600);
		expect(a.map((s) => [s.x, s.y, s.z])).not.toEqual(b.map((s) => [s.x, s.y, s.z]));
	});

	test("star count scales with area and is clamped", () => {
		expect(starCount(1440, 900)).toBeGreaterThan(starCount(390, 400));
		expect(starCount(0, 0)).toBe(MIN_STARS);
		expect(starCount(10000, 10000)).toBe(MAX_STARS);
	});

	test("every star is within range and depth-sorted (far first)", () => {
		const stars = generateStars(42, 1024, 768);
		expect(stars.length).toBeGreaterThanOrEqual(MIN_STARS);
		expect(stars.length).toBeLessThanOrEqual(MAX_STARS);
		for (let i = 0; i < stars.length; i++) {
			const star = stars[i];
			expect(star.x).toBeGreaterThanOrEqual(0);
			expect(star.x).toBeLessThan(1);
			expect(star.y).toBeGreaterThanOrEqual(0);
			expect(star.y).toBeLessThan(1);
			expect(star.z).toBeGreaterThan(0);
			expect(star.z).toBeLessThanOrEqual(1);
			expect(star.size).toBeGreaterThan(0);
			expect(star.alpha).toBeGreaterThan(0);
			expect(star.alpha).toBeLessThanOrEqual(1);
			expect(star.tint).toContain("A");
			if (i > 0) expect(stars[i - 1].z).toBeLessThanOrEqual(star.z);
		}
	});

	test("twinkle alpha stays in [0.08, 1] over a long timeline", () => {
		const stars = generateStars(7, 640, 480);
		for (let t = 0; t < 60_000; t += 137) {
			for (const star of stars) {
				const alpha = twinkleAlpha(star, t);
				expect(alpha).toBeGreaterThanOrEqual(0.08);
				expect(alpha).toBeLessThanOrEqual(1);
			}
		}
	});

	test("driftPx wraps around the canvas width", () => {
		const [star] = generateStars(9, 800, 600);
		const atStart = driftPx(star, 0, 800);
		expect(atStart).toBeGreaterThanOrEqual(-20);
		expect(atStart).toBeLessThanOrEqual(800 + 20);
		// Over time the star must keep moving; it must re-wrap rather than run off.
		const later = driftPx(star, 3_000, 800);
		expect(later).not.toBe(atStart);
		expect(later).toBeGreaterThanOrEqual(-20);
		expect(later).toBeLessThanOrEqual(800 + 20);
	});

	test("DPR is clamped to the bucket", () => {
		expect(clampDpr(3.5)).toBe(MAX_DPR);
		expect(clampDpr(1.5)).toBe(1.5);
		expect(clampDpr(0)).toBe(1);
		expect(clampDpr(Number.NaN)).toBe(1);
	});
});
