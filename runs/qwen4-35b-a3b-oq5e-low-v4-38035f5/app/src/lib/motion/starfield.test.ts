/**
 * M5 starfield unit tests — the pure parallax model behind the canvas backdrop:
 * deterministic seeded generation, bounded normalized coordinates, and drift
 * stepping that can never produce NaN or escape [0,1).
 */
import { describe, expect, it } from "vitest";
import {
	advanceStarfield,
	createStarfield,
	NEBULAE,
	type Star,
	type Starfield,
	twinkleAlpha,
} from "./starfield";

const TOTAL_STARS = 198;

function allStars(field: Starfield): Star[] {
	return field.layers.flatMap((layer) => layer.stars);
}

describe("createStarfield", () => {
	it("is deterministic: the same seed reproduces the identical star model", () => {
		expect(JSON.stringify(createStarfield(42))).toBe(JSON.stringify(createStarfield(42)));
	});

	it("produces different fields for different seeds", () => {
		expect(JSON.stringify(createStarfield(1))).not.toBe(JSON.stringify(createStarfield(2)));
	});

	it("spawns three depth layers with a capped total star count", () => {
		const field = createStarfield(7);
		expect(field.layers).toHaveLength(3);
		expect(allStars(field)).toHaveLength(TOTAL_STARS);
	});

	it("keeps every star finite inside normalized [0,1) bounds", () => {
		for (const star of allStars(createStarfield(99))) {
			expect(Number.isFinite(star.x)).toBe(true);
			expect(Number.isFinite(star.y)).toBe(true);
			expect(star.x).toBeGreaterThanOrEqual(0);
			expect(star.x).toBeLessThan(1);
			expect(star.y).toBeGreaterThanOrEqual(0);
			expect(star.y).toBeLessThan(1);
			expect(star.radius).toBeGreaterThan(0);
			expect(star.alpha).toBeGreaterThan(0);
			expect(star.alpha).toBeLessThanOrEqual(1);
		}
	});
});

describe("advanceStarfield", () => {
	it("drifts stars along their layer vectors and wraps into [0,1)", () => {
		const field = createStarfield(5);
		advanceStarfield(field, 1 / 60);
		for (const star of allStars(field)) {
			expect(Number.isFinite(star.x)).toBe(true);
			expect(Number.isFinite(star.y)).toBe(true);
			expect(star.x).toBeGreaterThanOrEqual(0);
			expect(star.x).toBeLessThan(1);
			expect(star.y).toBeGreaterThanOrEqual(0);
			expect(star.y).toBeLessThan(1);
		}
	});

	it("is deterministic under identical step sequences", () => {
		const a = createStarfield(11);
		const b = createStarfield(11);
		for (let i = 0; i < 120; i += 1) {
			advanceStarfield(a, 1 / 60);
			advanceStarfield(b, 1 / 60);
		}
		expect(JSON.stringify(a)).toBe(JSON.stringify(b));
	});

	it("clamps pathological dt (negative or huge) instead of exploding", () => {
		const reference = createStarfield(3);
		const capped = createStarfield(3);
		advanceStarfield(reference, 0.25);
		advanceStarfield(capped, 10_000);
		expect(JSON.stringify(reference)).toBe(JSON.stringify(capped));

		const still = createStarfield(3);
		advanceStarfield(still, -5);
		expect(JSON.stringify(still)).toBe(JSON.stringify(createStarfield(3)));
	});
});

describe("nebulae + twinkle", () => {
	it("exposes a small set of subtle nebula blobs", () => {
		expect(NEBULAE.length).toBeGreaterThan(0);
		expect(NEBULAE.length).toBeLessThanOrEqual(4);
		for (const nebula of NEBULAE) {
			expect(nebula.alpha).toBeGreaterThan(0);
			expect(nebula.alpha).toBeLessThan(0.1);
		}
	});

	it("twinkle stays within the star's base alpha envelope", () => {
		const layer = createStarfield(13).layers[0];
		if (!layer) {
			throw new Error("starfield must expose three layers");
		}
		const star = layer.stars[0];
		if (!star) {
			throw new Error("star layer must not be empty");
		}
		for (let t = 0; t < 30; t += 1.3) {
			const alpha = twinkleAlpha(star, t);
			expect(alpha).toBeGreaterThan(0);
			expect(alpha).toBeLessThanOrEqual(star.alpha);
		}
	});
});
