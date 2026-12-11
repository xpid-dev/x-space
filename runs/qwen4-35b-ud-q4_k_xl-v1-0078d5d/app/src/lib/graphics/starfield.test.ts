import { describe, expect, it } from "vitest";
import {
	BASE_DRIFT_SPEED,
	generateStarfield,
	layerOffset,
	PARALLAX_STEP,
	seededRng,
	starCountFor,
} from "./starfield";

describe("seededRng", () => {
	it("is deterministic for a given seed", () => {
		const a = seededRng(1234);
		const b = seededRng(1234);
		const seqA = Array.from({ length: 25 }, () => a());
		const seqB = Array.from({ length: 25 }, () => b());
		expect(seqA).toEqual(seqB);
	});

	it("produces values within [0, 1)", () => {
		const rng = seededRng(42);
		for (let i = 0; i < 500; i++) {
			const value = rng();
			expect(value).toBeGreaterThanOrEqual(0);
			expect(value).toBeLessThan(1);
		}
	});

	it("diverges across different seeds", () => {
		const a = seededRng(1);
		const b = seededRng(2);
		expect(a()).not.toBe(b());
	});
});

describe("generateStarfield", () => {
	it("builds the requested layers and star counts", () => {
		const layers = generateStarfield(seededRng(7), 3, 40);
		expect(layers).toHaveLength(3);
		for (const layer of layers) {
			expect(layer.stars).toHaveLength(40);
		}
	});

	it("keeps every star within normalized bounds with positive radii", () => {
		const layers = generateStarfield(seededRng(99), 3, 120);
		for (const layer of layers) {
			for (const star of layer.stars) {
				expect(star.x).toBeGreaterThanOrEqual(0);
				expect(star.x).toBeLessThan(1);
				expect(star.y).toBeGreaterThanOrEqual(0);
				expect(star.y).toBeLessThan(1);
				expect(star.radius).toBeGreaterThan(0);
				expect(star.twinkle).toBeGreaterThanOrEqual(0);
				expect(star.twinkle).toBeLessThan(1);
			}
		}
	});

	it("makes nearer layers drift faster (parallax cue)", () => {
		const layers = generateStarfield(seededRng(5), 3, 10);
		// depth spans 0 (far) → 1 (near) across the layer count.
		expect(layers[0].speed).toBeCloseTo(BASE_DRIFT_SPEED * PARALLAX_STEP ** 0, 10);
		expect(layers[1].speed).toBeCloseTo(BASE_DRIFT_SPEED * PARALLAX_STEP ** 0.5, 10);
		expect(layers[2].speed).toBeCloseTo(BASE_DRIFT_SPEED * PARALLAX_STEP ** 1, 10);
		expect(layers[0].speed).toBeLessThan(layers[1].speed);
		expect(layers[1].speed).toBeLessThan(layers[2].speed);
	});

	it("is fully deterministic for a fixed seed", () => {
		const a = generateStarfield(seededRng(2024), 3, 30);
		const b = generateStarfield(seededRng(2024), 3, 30);
		expect(a).toEqual(b);
	});
});

describe("layerOffset", () => {
	it("grows linearly with elapsed time and wraps into [0, 1)", () => {
		const layers = generateStarfield(seededRng(3), 1, 5);
		const layer = layers[0];
		const offset = layerOffset(layer, 10);
		expect(offset).toBeCloseTo((layer.speed * 10) % 1, 10);
		// A full wrap period returns to (nearly) the same offset.
		const period = 1 / layer.speed;
		expect(layerOffset(layer, period)).toBeCloseTo(0, 6);
	});

	it("stays in bounds for large elapsed times", () => {
		const layers = generateStarfield(seededRng(4), 2, 5);
		for (const layer of layers) {
			const offset = layerOffset(layer, 123_456.789);
			expect(offset).toBeGreaterThanOrEqual(0);
			expect(offset).toBeLessThan(1);
		}
	});
});

describe("starCountFor", () => {
	it("scales with viewport area but stays clamped", () => {
		expect(starCountFor(320, 240)).toBeGreaterThanOrEqual(24); // floor
		expect(starCountFor(1920, 1080)).toBeLessThanOrEqual(70); // ceiling
		const small = starCountFor(800, 600);
		const large = starCountFor(1600, 1200);
		expect(large).toBeGreaterThan(small);
	});

	it("never returns nonsense for degenerate sizes", () => {
		expect(starCountFor(0, 0)).toBeGreaterThanOrEqual(24);
	});
});
