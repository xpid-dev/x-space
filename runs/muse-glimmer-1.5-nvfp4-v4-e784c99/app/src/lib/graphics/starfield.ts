export interface Star {
	/** Normalized position in [0,1). */
	x: number;
	y: number;
	/** Radius in CSS px. */
	r: number;
	/** Drift speed (normalized units per second, layer-scaled). */
	speed: number;
	/** Twinkle phase in radians. */
	phase: number;
	/** Layer index 0 (far) .. 2 (near). */
	layer: number;
}

export const STARFIELD_SEED = 1337;
const LAYER_COUNTS = [140, 80, 40] as const;
const LAYER_SPEEDS = [0.004, 0.01, 0.022] as const;
const LAYER_RADII = [0.6, 0.9, 1.4] as const;

function mulberry32(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a |= 0;
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** Deterministic star set: same seed => same stars, stable across resizes. */
export function generateStars(seed: number = STARFIELD_SEED): Star[] {
	const rand = mulberry32(seed);
	const stars: Star[] = [];
	LAYER_COUNTS.forEach((count, layer) => {
		for (let i = 0; i < count; i += 1) {
			stars.push({
				x: rand(),
				y: rand(),
				r: (LAYER_RADII[layer] ?? 0.6) * (0.7 + rand() * 0.6),
				speed: (LAYER_SPEEDS[layer] ?? 0.01) * (0.7 + rand() * 0.6),
				phase: rand() * Math.PI * 2,
				layer,
			});
		}
	});
	return stars;
}

/** Wrap a normalized coordinate into [0,1). */
export function wrap01(v: number): number {
	return ((v % 1) + 1) % 1;
}

/** Star position after `t` seconds of downward drift (time-based parallax). */
export function starPosition(star: Star, t: number): { x: number; y: number } {
	return { x: star.x, y: wrap01(star.y + star.speed * t) };
}

export function starAlpha(star: Star, t: number): number {
	// Bright enough to read through the enhanced frame / translucent tiles;
	// far layers stay dimmer than near ones via the layer-scaled frequency.
	return 0.55 + 0.4 * Math.sin(t * (1.1 + star.layer * 0.5) + star.phase);
}
