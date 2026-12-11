/**
 * Deterministic parallax starfield generation for the Enhanced Visuals
 * `<canvas>` backdrop. Pure TypeScript (no DOM): the Svelte component owns
 * the canvas drawing, while this module owns seeded generation and the
 * per-frame drift math so both are unit-testable.
 */

/** Source of pseudo-random numbers in [0, 1) (same shape as the engine Rng). */
export type Rng = () => number;

/** A single star in normalized (0..1) board coordinates. */
export interface Star {
	/** Horizontal position, 0..1 (wraps with the parallax drift). */
	x: number;
	/** Vertical position, 0..1. */
	y: number;
	/** Star radius in CSS pixels. */
	radius: number;
	/** 0..1 twinkle phase offset so stars never pulse in sync. */
	twinkle: number;
}

/** One parallax layer: stars drifting at a layer-specific speed. */
export interface StarfieldLayer {
	/** Horizontal drift speed in normalized units per second. */
	speed: number;
	readonly stars: Star[];
}

/** Multiplier between adjacent parallax layers (nearest layer is fastest). */
export const PARALLAX_STEP = 2.2;

/** Base drift speed of the farthest (slowest) layer, in units per second. */
export const BASE_DRIFT_SPEED = 0.004;

/** Deterministic small-fast PRNG (mulberry32) so tests never flake. */
export function seededRng(seed: number): Rng {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = state;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/**
 * Generate `layerCount` parallax star layers with `starsPerLayer` stars each.
 * Distant layers are sparse, dim and slow; near layers are denser, brighter
 * and drift faster — the classic parallax cue.
 */
export function generateStarfield(rng: Rng, layerCount = 3, starsPerLayer = 70): StarfieldLayer[] {
	const layers: StarfieldLayer[] = [];
	for (let layer = 0; layer < layerCount; layer++) {
		const depth = layer / Math.max(1, layerCount - 1); // 0 = far, 1 = near
		const speed = BASE_DRIFT_SPEED * PARALLAX_STEP ** depth;
		const stars: Star[] = [];
		for (let i = 0; i < starsPerLayer; i++) {
			stars.push({
				x: rng(),
				y: rng(),
				radius: 0.4 + depth * 0.9 + rng() * 0.5,
				twinkle: rng(),
			});
		}
		layers.push({ speed, stars });
	}
	return layers;
}

/**
 * Horizontal offset of a layer after `elapsedSeconds`, wrapped into [0, 1)
 * so star positions can wrap seamlessly with a modulo.
 */
export function layerOffset(layer: StarfieldLayer, elapsedSeconds: number): number {
	const offset = (layer.speed * elapsedSeconds) % 1;
	return offset < 0 ? offset + 1 : offset;
}

/**
 * Star count for a viewport area, clamped so laptops and tablets keep the
 * backdrop comfortably inside a 60 FPS budget.
 */
export function starCountFor(widthPx: number, heightPx: number, perLayer = 70): number {
	const area = Math.max(1, widthPx * heightPx);
	const scaled = Math.round(area / 14_000);
	return Math.max(24, Math.min(perLayer, scaled));
}
