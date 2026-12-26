import { describe, expect, it } from "vitest";
import {
	effectiveDpr,
	generateNebulaBlobs,
	generateStars,
	layerSpeed,
	MAX_STARS,
	MIN_STARS,
	mulberry32,
	starAlpha,
	starCountForArea,
	starYAt,
} from "./starfield";

describe("mulberry32", () => {
	it("is deterministic and stays in [0, 1)", () => {
		const a = mulberry32(42);
		const b = mulberry32(42);
		for (let i = 0; i < 20; i++) {
			const value = a();
			expect(value).toBe(b());
			expect(value).toBeGreaterThanOrEqual(0);
			expect(value).toBeLessThan(1);
		}
		expect(mulberry32(1)()).not.toBe(mulberry32(2)());
	});
});

describe("starCountForArea", () => {
	it("caps at MAX_STARS on desktop-sized areas", () => {
		expect(starCountForArea(1440, 900)).toBe(MAX_STARS);
	});

	it("stays near the floor on phone-sized areas and scales in between", () => {
		expect(starCountForArea(390, 844)).toBeGreaterThanOrEqual(MIN_STARS);
		expect(starCountForArea(390, 844)).toBeLessThan(100);
		const mid = starCountForArea(800, 600);
		expect(mid).toBeGreaterThan(MIN_STARS);
		expect(mid).toBeLessThan(MAX_STARS);
	});

	it("returns 0 for degenerate areas", () => {
		expect(starCountForArea(0, 100)).toBe(0);
		expect(starCountForArea(100, -1)).toBe(0);
	});
});

describe("generateStars", () => {
	it("is deterministic for the same seed and bounds", () => {
		expect(generateStars(800, 600, 7)).toEqual(generateStars(800, 600, 7));
		expect(generateStars(800, 600, 7)).not.toEqual(generateStars(800, 600, 8));
	});

	it("keeps every star in bounds with a valid layer", () => {
		for (const star of generateStars(500, 400, 99)) {
			expect(star.x).toBeGreaterThanOrEqual(0);
			expect(star.x).toBeLessThan(500);
			expect(star.y).toBeGreaterThanOrEqual(0);
			expect(star.y).toBeLessThan(400);
			expect([1, 2, 3]).toContain(star.layer);
			expect(star.radius).toBeGreaterThan(0);
		}
	});

	it("respects the cap and returns nothing for degenerate areas", () => {
		expect(generateStars(2000, 2000, 1, 10)).toHaveLength(10);
		expect(generateStars(0, 100, 1)).toEqual([]);
	});
});

describe("parallax helpers", () => {
	it("nearer layers drift faster", () => {
		expect(layerSpeed(1)).toBeLessThan(layerSpeed(2));
		expect(layerSpeed(2)).toBeLessThan(layerSpeed(3));
	});

	it("wraps drifted positions back into [0, height)", () => {
		const star = generateStars(100, 100, 3)[0];
		expect(star).toBeDefined();
		if (!star) return;
		for (const elapsed of [0, 1, 37.5, 1000]) {
			const y = starYAt(star, elapsed, 100);
			expect(y).toBeGreaterThanOrEqual(0);
			expect(y).toBeLessThan(100);
		}
		expect(starYAt(star, 0, 100)).toBe(star.y);
	});

	it("twinkle alpha stays within [0.45, 1]", () => {
		for (const star of generateStars(100, 100, 5)) {
			for (const elapsed of [0, 0.7, 3.1, 12]) {
				expect(starAlpha(star, elapsed)).toBeGreaterThanOrEqual(0.45);
				expect(starAlpha(star, elapsed)).toBeLessThanOrEqual(1);
			}
		}
	});
});

describe("effectiveDpr", () => {
	it("caps at 2 and defaults to 1", () => {
		expect(effectiveDpr(3)).toBe(2);
		expect(effectiveDpr(1.5)).toBe(1.5);
		expect(effectiveDpr(undefined)).toBe(1);
		expect(effectiveDpr(0)).toBe(1);
		expect(effectiveDpr(Number.NaN)).toBe(1);
	});
});

describe("generateNebulaBlobs", () => {
	it("is deterministic, bounded, and non-empty on real areas", () => {
		const blobs = generateNebulaBlobs(1440, 900, 11);
		expect(blobs).toEqual(generateNebulaBlobs(1440, 900, 11));
		expect(blobs.length).toBeGreaterThanOrEqual(3);
		for (const blob of blobs) {
			expect(blob.x).toBeGreaterThanOrEqual(0);
			expect(blob.x).toBeLessThanOrEqual(1440);
			expect(blob.y).toBeGreaterThanOrEqual(0);
			expect(blob.y).toBeLessThanOrEqual(900);
			expect(blob.alpha).toBeGreaterThan(0);
			expect(blob.alpha).toBeLessThanOrEqual(0.2);
		}
		expect(generateNebulaBlobs(0, 10, 1)).toEqual([]);
	});
});
