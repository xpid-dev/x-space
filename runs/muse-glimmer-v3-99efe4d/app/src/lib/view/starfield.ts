/**
 * Pure starfield + nebula generation for the enhanced backdrop.
 *
 * Deterministic: the same (width, height, seed) always yields the same
 * field, so unit tests pin the layout and the backdrop never reshuffles
 * between frames — stars only *move* (parallax drift + twinkle) via the
 * pure offset helpers here. Rendering lives in SpaceBackdrop.svelte;
 * this module knows no canvas, DOM, or Svelte.
 *
 * Performance budget (documented, pinned by tests): star count scales
 * with canvas area and is clamped to [MIN_STARS, MAX_STARS]; device pixel
 * ratio is capped at DPR_CAP so phones do not pay for 3x fill rates.
 */

export const MAX_STARS = 220;
export const MIN_STARS = 60;
/** One star per this many square pixels, before clamping. */
export const STAR_AREA_PER_STAR = 5_000;
export const DPR_CAP = 2;

export interface Star {
	/** CSS-pixel position at offset 0. */
	x: number;
	y: number;
	/** Parallax layer: 1 = far/slow, 3 = near/fast. */
	layer: 1 | 2 | 3;
	radius: number;
	/** Twinkle phase (radians). */
	phase: number;
	/** Palette hue: 0 = white-blue, 1 = warm gold, 2 = cyan. */
	hue: 0 | 1 | 2;
}

export interface NebulaBlob {
	x: number;
	y: number;
	radius: number;
	/** CSS color for the radial gradient core. */
	color: string;
	alpha: number;
}

/** Deterministic PRNG (mulberry32) — the only randomness source. */
export function mulberry32(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = state;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
	};
}

export function starCountForArea(width: number, height: number): number {
	if (width <= 0 || height <= 0) return 0;
	return Math.min(
		MAX_STARS,
		Math.max(MIN_STARS, Math.floor((width * height) / STAR_AREA_PER_STAR)),
	);
}

export function effectiveDpr(devicePixelRatio: number | undefined): number {
	if (!devicePixelRatio || !Number.isFinite(devicePixelRatio) || devicePixelRatio <= 0) {
		return 1;
	}
	return Math.min(DPR_CAP, devicePixelRatio);
}

export function generateStars(
	width: number,
	height: number,
	seed: number,
	cap: number = MAX_STARS,
): Star[] {
	if (width <= 0 || height <= 0) return [];
	const count = Math.min(cap, starCountForArea(width, height));
	const rng = mulberry32(seed);
	const stars: Star[] = [];
	for (let i = 0; i < count; i++) {
		const layer = (1 + Math.floor(rng() * 3)) as 1 | 2 | 3;
		stars.push({
			x: rng() * width,
			y: rng() * height,
			layer,
			radius: 0.5 + rng() * (0.4 + layer * 0.5),
			phase: rng() * Math.PI * 2,
			hue: Math.floor(rng() * 3) as 0 | 1 | 2,
		});
	}
	return stars;
}

/** Drift speed in CSS px/s per layer — nearer layers move faster. */
export function layerSpeed(layer: number): number {
	switch (layer) {
		case 3:
			return 4;
		case 2:
			return 1.5;
		default:
			return 0.5;
	}
}

/** Vertical position after drifting `elapsedSeconds` at the layer's speed, wrapped into [0, height). */
export function starYAt(star: Star, elapsedSeconds: number, height: number): number {
	if (height <= 0) return star.y;
	const offset = elapsedSeconds * layerSpeed(star.layer);
	return (((star.y - offset) % height) + height) % height;
}

/** Twinkle alpha in [0.45, 1] — slow, subtle, never fully invisible. */
export function starAlpha(star: Star, elapsedSeconds: number): number {
	return (
		0.45 + 0.55 * (0.5 + 0.5 * Math.sin(elapsedSeconds * (0.8 + star.layer * 0.4) + star.phase))
	);
}

const NEBULA_COLORS = ["#155e75", "#4c1d95", "#7c2d12", "#0e7490"] as const;

/** Soft, large nebula glows pre-rendered to an offscreen canvas on resize only. */
export function generateNebulaBlobs(width: number, height: number, seed: number): NebulaBlob[] {
	if (width <= 0 || height <= 0) return [];
	const rng = mulberry32(seed ^ 0x9e3779b9);
	const count = width * height >= 500_000 ? 4 : 3;
	const blobs: NebulaBlob[] = [];
	for (let i = 0; i < count; i++) {
		blobs.push({
			x: (0.15 + rng() * 0.7) * width,
			y: (0.15 + rng() * 0.7) * height,
			radius: (0.25 + rng() * 0.3) * Math.max(width, height),
			color: NEBULA_COLORS[i % NEBULA_COLORS.length] as string,
			alpha: 0.1 + rng() * 0.08,
		});
	}
	return blobs;
}
