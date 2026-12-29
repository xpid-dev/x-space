/** Deterministic, pure starfield model — no DOM, no clocks, no Math.random. */

export interface Star {
	x: number; // 0..1 fraction of width
	y: number; // 0..1 fraction of height
	/** 0 (far, slow) .. 1 (near, fast). */
	depth: number;
	/** Twinkle phase in radians. */
	phase: number;
	/** Twinkle speed multiplier. */
	speed: number;
}

export interface Nebula {
	x: number; // 0..1
	y: number; // 0..1
	radius: number; // fraction of min(width, height)
	hue: number; // 190 (cyan) .. 300 (violet)
}

export const MAX_DPR = 2;
export const MAX_STARS = 280;

export function cappedDpr(devicePixelRatio: number): number {
	if (!Number.isFinite(devicePixelRatio) || devicePixelRatio <= 0) return 1;
	return Math.min(MAX_DPR, devicePixelRatio);
}

export function starBudget(hardwareConcurrency: number, width: number, height: number): number {
	const tier = hardwareConcurrency >= 8 ? 240 : hardwareConcurrency >= 4 ? 170 : 100;
	const areaScaled = Math.floor((width * height) / 9000);
	return Math.max(40, Math.min(MAX_STARS, tier, areaScaled));
}

import { mulberry32 } from "$lib/rng";

/** Same seed + dimensions always produce the same field (testable, stable). */
export function createStars(seed: number, count: number, width: number, height: number): Star[] {
	const rng = mulberry32(seed);
	const stars: Star[] = [];
	for (let i = 0; i < count; i += 1) {
		stars.push({
			x: rng(),
			y: rng(),
			depth: rng(),
			phase: rng() * Math.PI * 2,
			speed: 0.6 + rng() * 1.4,
		});
	}
	// `width`/`height` are accepted so callers scale the budget by area;
	// positions are fractions, so the field is resolution-independent.
	void width;
	void height;
	return stars;
}

export function createNebulae(seed: number): Nebula[] {
	const rng = mulberry32((seed ^ 0x9e3779b9) >>> 0);
	const nebulae: Nebula[] = [];
	for (let i = 0; i < 3; i += 1) {
		nebulae.push({
			x: 0.15 + rng() * 0.7,
			y: 0.15 + rng() * 0.7,
			radius: 0.28 + rng() * 0.22,
			hue: 190 + rng() * 110,
		});
	}
	return nebulae;
}

/** Drift stars downward (slow parallax) and wrap; returns a new array. */
export function stepStars(stars: readonly Star[], dtSeconds: number): Star[] {
	if (dtSeconds <= 0) return [...stars];
	return stars.map((star) => {
		const nextY = (star.y + dtSeconds * 0.008 * (0.25 + star.depth)) % 1;
		return { ...star, y: nextY };
	});
}

export function starAlpha(star: Star, timeSeconds: number): number {
	const twinkle = 0.55 + 0.45 * Math.sin(timeSeconds * star.speed * 2 + star.phase);
	return 0.35 + 0.65 * twinkle * (0.4 + 0.6 * star.depth);
}

/** Paint one frame: nebula glows first, then parallax stars. */
export function drawStarfield(
	ctx: CanvasRenderingContext2D,
	width: number,
	height: number,
	stars: readonly Star[],
	nebulae: readonly Nebula[],
	timeSeconds: number,
): void {
	ctx.clearRect(0, 0, width, height);
	const minDim = Math.min(width, height);
	for (const nebula of nebulae) {
		const radius = nebula.radius * minDim;
		const gradient = ctx.createRadialGradient(
			nebula.x * width,
			nebula.y * height,
			0,
			nebula.x * width,
			nebula.y * height,
			radius,
		);
		gradient.addColorStop(0, `hsla(${nebula.hue}, 90%, 60%, 0.14)`);
		gradient.addColorStop(0.6, `hsla(${nebula.hue}, 90%, 55%, 0.05)`);
		gradient.addColorStop(1, `hsla(${nebula.hue}, 90%, 55%, 0)`);
		ctx.fillStyle = gradient;
		ctx.fillRect(nebula.x * width - radius, nebula.y * height - radius, radius * 2, radius * 2);
	}
	for (const star of stars) {
		const size = 0.7 + star.depth * 1.8;
		ctx.globalAlpha = starAlpha(star, timeSeconds);
		ctx.fillStyle = star.depth > 0.75 ? "#e0f2fe" : "#bae6fd";
		ctx.beginPath();
		ctx.arc(star.x * width, star.y * height, size, 0, Math.PI * 2);
		ctx.fill();
	}
	ctx.globalAlpha = 1;
}
