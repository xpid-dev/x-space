import { describe, expect, it } from "vitest";
import {
	createStarfield,
	MAX_STARS,
	MIN_STARS,
	mulberry32,
	setStarfieldPointer,
	shootingStarAt,
	starAlpha,
	starCountForViewport,
	starScreenPosition,
	stepStarfield,
} from "./starfield";

describe("deterministic starfield model", () => {
	it("generates identical layouts for the same seed and different layouts for another", () => {
		const a = createStarfield(1280, 720, 42);
		const b = createStarfield(1280, 720, 42);
		const c = createStarfield(1280, 720, 43);
		expect(a.stars).toEqual(b.stars);
		expect(a.stars).not.toEqual(c.stars);
	});

	it("keeps PRNG output in [0, 1)", () => {
		const rng = mulberry32(123);
		for (let index = 0; index < 50; index++) {
			const value = rng();
			expect(value).toBeGreaterThanOrEqual(0);
			expect(value).toBeLessThan(1);
		}
	});

	it("clamps star density to the performance budget", () => {
		expect(starCountForViewport(10, 10)).toBe(MIN_STARS);
		expect(starCountForViewport(4000, 4000)).toBe(MAX_STARS);
		const desktop = createStarfield(1440, 900);
		expect(desktop.stars.length).toBeLessThanOrEqual(MAX_STARS);
		expect(desktop.stars.length).toBeGreaterThanOrEqual(MIN_STARS);
		for (const star of desktop.stars) {
			expect(star.x).toBeGreaterThanOrEqual(0);
			expect(star.x).toBeLessThanOrEqual(1440);
			expect(star.y).toBeGreaterThanOrEqual(0);
			expect(star.y).toBeLessThanOrEqual(900);
			expect(star.depth).toBeGreaterThan(0);
			expect(star.depth).toBeLessThanOrEqual(1);
			expect(star.size).toBeGreaterThan(0);
			expect(star.alpha).toBeGreaterThan(0);
			expect(star.alpha).toBeLessThanOrEqual(1);
		}
	});

	it("drifts near stars faster than distant stars and wraps at viewport edges", () => {
		const model = createStarfield(100, 100, 7);
		model.stars = [
			{
				x: 99,
				y: 102.8,
				depth: 1,
				size: 1,
				alpha: 0.8,
				twinkleSpeed: 1,
				phase: 0,
				tint: 0,
			},
			{
				x: 10,
				y: 10,
				depth: 0.25,
				size: 1,
				alpha: 0.5,
				twinkleSpeed: 1,
				phase: 0,
				tint: 1,
			},
		];
		const dt = stepStarfield(model, 0.05);
		expect(dt).toBeCloseTo(0.05);
		const nearStar = model.stars[0];
		const farStar = model.stars[1];
		if (!nearStar || !farStar) throw new Error("stars missing");
		expect(nearStar.x - 99).toBeGreaterThan(farStar.x - 10);
		expect(farStar.x - 10).toBeGreaterThan(0);
		expect(nearStar.y).toBeLessThan(0);
		for (let index = 0; index < 9; index++) stepStarfield(model, 0.05);
		expect(nearStar.x).toBeLessThan(0);
		expect(farStar.x).toBeGreaterThan(10);
	});

	it("clamps oversized frame deltas so backgrounding never teleports stars", () => {
		const model = createStarfield(400, 300, 7);
		const dt = stepStarfield(model, 5);
		expect(dt).toBe(0.05);
		expect(model.time).toBeCloseTo(0.05);
	});

	it("eases pointer parallax toward the target and wraps star positions", () => {
		const model = createStarfield(400, 300, 8);
		setStarfieldPointer(model, 2, -2);
		expect(model.targetPointerX).toBe(1);
		expect(model.targetPointerY).toBe(-1);
		for (let index = 0; index < 40; index++) stepStarfield(model, 0.05);
		expect(model.pointerX).toBeGreaterThan(0.9);
		expect(model.pointerY).toBeLessThan(-0.9);
		const star = model.stars[0];
		if (!star) throw new Error("star missing");
		const position = starScreenPosition(star, model);
		expect(position.x).toBeGreaterThanOrEqual(-3);
		expect(position.x).toBeLessThanOrEqual(model.width + 3);
		expect(position.y).toBeGreaterThanOrEqual(-3);
		expect(position.y).toBeLessThanOrEqual(model.height + 3);
	});

	it("keeps twinkle alpha inside a positive range", () => {
		const model = createStarfield(400, 300, 9);
		const star = model.stars[0];
		if (!star) throw new Error("star missing");
		for (let time = 0; time < 6; time += 0.37) {
			const alpha = starAlpha(star, time);
			expect(alpha).toBeGreaterThan(0);
			expect(alpha).toBeLessThanOrEqual(star.alpha);
		}
	});

	it("derives a deterministic periodic shooting star without timers", () => {
		const model = createStarfield(1280, 720, 3);
		model.time = 0.5;
		const shooting = shootingStarAt(model);
		expect(shooting).not.toBeNull();
		expect(shooting?.progress).toBeGreaterThan(0);
		expect(shooting?.alpha).toBeGreaterThan(0);
		model.time = 5;
		expect(shootingStarAt(model)).toBeNull();
	});
});
