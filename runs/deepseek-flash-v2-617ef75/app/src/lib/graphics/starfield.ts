/**
 * Deterministic starfield model for the enhanced space backdrop.
 * Pure data/math only — the canvas renderer lives in `starfieldScene.ts`.
 */

export interface Star {
	x: number;
	y: number;
	/** 0.25 (distant, slow) → 1 (near, fast). Drives size, brightness, drift and parallax. */
	depth: number;
	size: number;
	alpha: number;
	twinkleSpeed: number;
	phase: number;
	/** Index into the nebula star-sprite palette. */
	tint: number;
}

export interface StarfieldModel {
	width: number;
	height: number;
	time: number;
	pointerX: number;
	pointerY: number;
	targetPointerX: number;
	targetPointerY: number;
	stars: Star[];
}

export const MAX_STARS = 160;
export const MIN_STARS = 64;
export const STAR_DENSITY_DIVISOR = 7800;

/** Deterministic mulberry32 PRNG so star layouts repeat across reloads and tests. */
export function mulberry32(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = state;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

export function starCountForViewport(width: number, height: number): number {
	const area = Math.max(0, width * height);
	const count = Math.round(area / STAR_DENSITY_DIVISOR);
	return Math.min(MAX_STARS, Math.max(MIN_STARS, count));
}

export function createStarfield(width: number, height: number, seed = 0x5eed1234): StarfieldModel {
	const safeWidth = Math.max(1, width);
	const safeHeight = Math.max(1, height);
	const rng = mulberry32(seed);
	const count = starCountForViewport(safeWidth, safeHeight);
	const stars: Star[] = [];
	for (let index = 0; index < count; index++) {
		// Bias depth toward distant stars so the few near stars feel bright.
		const depth = 0.25 + rng() * 0.75 * rng();
		const size = 0.45 + depth * 1.45 + rng() * 0.35;
		stars.push({
			x: rng() * safeWidth,
			y: rng() * safeHeight,
			depth,
			size,
			alpha: 0.32 + rng() * 0.5,
			twinkleSpeed: 0.6 + rng() * 2.1,
			phase: rng() * Math.PI * 2,
			tint: Math.floor(rng() * 4) % 4,
		});
	}
	return {
		width: safeWidth,
		height: safeHeight,
		time: 0,
		pointerX: 0,
		pointerY: 0,
		targetPointerX: 0,
		targetPointerY: 0,
		stars,
	};
}

export function setStarfieldPointer(model: StarfieldModel, x: number, y: number): void {
	model.targetPointerX = Math.max(-1, Math.min(1, x));
	model.targetPointerY = Math.max(-1, Math.min(1, y));
}

/** Advances drift, parallax easing, and twinkle time. Returns the clamped dt used. */
export function stepStarfield(model: StarfieldModel, dtSeconds: number): number {
	const dt = Math.max(0, Math.min(0.05, dtSeconds));
	model.time += dt;
	const ease = Math.min(1, dt * 4.5);
	model.pointerX += (model.targetPointerX - model.pointerX) * ease;
	model.pointerY += (model.targetPointerY - model.pointerY) * ease;

	const width = model.width;
	const height = model.height;
	for (const star of model.stars) {
		// Distant stars barely move; near stars drift quickly across the viewport.
		star.x += dt * (1.4 + star.depth * 7.2);
		star.y += dt * (3.2 + star.depth * 17.5);
		if (star.x > width + 3) star.x = -3;
		if (star.y > height + 3) star.y = -3;
	}
	return dt;
}

function wrapCoordinate(value: number, max: number): number {
	const span = max + 6;
	const shifted = (((value + 3) % span) + span) % span;
	return shifted - 3;
}

/** Screen-space position including depth-weighted pointer parallax. */
export function starScreenPosition(star: Star, model: StarfieldModel): { x: number; y: number } {
	const parallaxX = model.pointerX * star.depth * 18;
	const parallaxY = model.pointerY * star.depth * 9;
	return {
		x: wrapCoordinate(star.x + parallaxX, model.width),
		y: wrapCoordinate(star.y + parallaxY, model.height),
	};
}

/** Twinkling opacity for a star at the current model time. */
export function starAlpha(star: Star, time: number): number {
	const wave = 0.72 + 0.28 * Math.sin(time * star.twinkleSpeed + star.phase);
	return star.alpha * wave;
}

export interface ShootingStar {
	x: number;
	y: number;
	dx: number;
	dy: number;
	progress: number;
	alpha: number;
}

const SHOOTING_STAR_PERIOD = 9.4;
const SHOOTING_STAR_DURATION = 0.95;

/**
 * Purely derived occasional shooting star, so it stays deterministic and
 * never needs its own timer.
 */
export function shootingStarAt(model: StarfieldModel): ShootingStar | null {
	const phase = model.time % SHOOTING_STAR_PERIOD;
	if (phase > SHOOTING_STAR_DURATION) return null;
	const cycle = Math.floor(model.time / SHOOTING_STAR_PERIOD);
	const progress = phase / SHOOTING_STAR_DURATION;
	const lane = (Math.sin(cycle * 12.9898 + 4.1) * 0.5 + 0.5) * 0.5 + 0.08;
	const startX = model.width * (0.18 + lane * 0.5);
	const startY = model.height * 0.06;
	const length = Math.min(model.width, model.height) * 0.34;
	return {
		x: startX + progress * length * 1.2,
		y: startY + progress * length * 0.62,
		dx: 1.2,
		dy: 0.62,
		progress,
		alpha: Math.sin(Math.PI * progress) * 0.55,
	};
}
