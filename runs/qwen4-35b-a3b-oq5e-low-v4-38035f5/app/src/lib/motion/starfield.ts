/**
 * Pure parallax starfield math (M5, docs/6-milestone-graphics.md §2).
 *
 * Zero DOM/Svelte imports — the canvas component owns rendering, this module
 * owns the deterministic star model: seeded generation (engine `mulberry32`),
 * normalized [0,1) coordinates, and drift stepping with wraparound. Vitest can
 * exercise the full model in plain node.
 */
import { mulberry32 } from "$lib/engine/rng";

export interface Star {
	/** Normalized [0,1) position. */
	x: number;
	y: number;
	/** Radius in CSS px at reference DPR. */
	radius: number;
	/** Parallax drift speed multiplier (deeper layers drift slower). */
	speed: number;
	/** Twinkle phase offset (radians). */
	phase: number;
	/** Base alpha 0–1. */
	alpha: number;
}

export interface StarLayer {
	readonly stars: Star[];
	/** Layer drift direction (unit-ish vector, normalized space per second). */
	readonly dirX: number;
	readonly dirY: number;
}

export interface Starfield {
	readonly layers: readonly StarLayer[];
}

/** Three depth layers: distant dust → mid field → near bright anchors. */
const LAYER_SPECS: readonly {
	count: number;
	speed: number;
	dirX: number;
	dirY: number;
	radius: [number, number];
	alpha: [number, number];
}[] = [
	{ count: 110, speed: 0.004, dirX: 0.8, dirY: 0.6, radius: [0.4, 0.9], alpha: [0.25, 0.5] },
	{ count: 60, speed: 0.009, dirX: 0.9, dirY: 0.44, radius: [0.7, 1.4], alpha: [0.4, 0.75] },
	{ count: 28, speed: 0.016, dirX: 1, dirY: 0.3, radius: [1.1, 2.1], alpha: [0.6, 0.95] },
];

/** Deterministic starfield: same seed → identical star model, forever. */
export function createStarfield(seed: number): Starfield {
	const rng = mulberry32(seed >>> 0);
	const layers = LAYER_SPECS.map((spec) => {
		const stars: Star[] = [];
		for (let i = 0; i < spec.count; i += 1) {
			stars.push({
				x: rng(),
				y: rng(),
				radius: spec.radius[0] + rng() * (spec.radius[1] - spec.radius[0]),
				speed: spec.speed * (0.75 + rng() * 0.5),
				phase: rng() * Math.PI * 2,
				alpha: spec.alpha[0] + rng() * (spec.alpha[1] - spec.alpha[0]),
			});
		}
		return { stars, dirX: spec.dirX, dirY: spec.dirY };
	});
	return { layers };
}

/** Drift every star along its layer vector (dt in seconds); wrap into [0,1). */
export function advanceStarfield(field: Starfield, dtSeconds: number): void {
	const dt = Math.max(0, Math.min(dtSeconds, 0.25));
	for (const layer of field.layers) {
		for (const star of layer.stars) {
			star.x = wrap01(star.x + layer.dirX * star.speed * dt);
			star.y = wrap01(star.y + layer.dirY * star.speed * dt);
		}
	}
}

function wrap01(value: number): number {
	const wrapped = value % 1;
	return wrapped < 0 ? wrapped + 1 : wrapped;
}

/** Subtle nebula glow blobs (normalized coords), painted under the stars. */
export interface Nebula {
	readonly x: number;
	readonly y: number;
	/** Radius as a fraction of the smaller viewport dimension. */
	readonly radius: number;
	readonly color: string;
	readonly alpha: number;
}

export const NEBULAE: readonly Nebula[] = [
	{ x: 0.22, y: 0.28, radius: 0.5, color: "143, 123, 255", alpha: 0.055 },
	{ x: 0.78, y: 0.7, radius: 0.55, color: "75, 225, 255", alpha: 0.045 },
	{ x: 0.6, y: 0.15, radius: 0.38, color: "88, 184, 255", alpha: 0.04 },
];

/** Twinkle-modulated alpha for a star at elapsed time `t` (seconds). */
export function twinkleAlpha(star: Star, tSeconds: number): number {
	const wave = Math.sin(tSeconds * 1.7 + star.phase);
	return star.alpha * (0.72 + 0.28 * wave);
}
