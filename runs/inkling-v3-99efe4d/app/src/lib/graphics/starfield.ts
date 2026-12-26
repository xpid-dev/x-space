/**
 * Starfield generation — pure data for the enhanced canvas backdrop.
 *
 * Deterministic (seeded via the engine's own mulberry32) so the field is
 * stable across reloads and easy to test. Stars carry a depth (`z` in
 * [0.15, 1]) that drives size, brightness, halo width, and drift speed —
 * near stars are big, bright, and parallax-fast; far ones are small, dim,
 * and nearly static.
 *
 * No DOM, no canvas, no animation — this module only computes.
 */

import { mulberry32 } from "$lib/engine/rng";

/** Max canvas devicePixelRatio — keeps phones and laptops both lightweight. */
export const MAX_DPR = 2;

/** Star density: stars per million canvas pixels (before clamping). */
export const STARS_PER_MPX = 110;

/** Lower bound — even tiny canvases still get a readable field. */
export const MIN_STARS = 48;

/** Upper bound — the backdrop must stay trivially cheap per frame. */
export const MAX_STARS = 170;

export interface Star {
	/** Fractional position 0..1 (x = horizontal, y = vertical). */
	x: number;
	y: number;
	/** Depth 0..1 — 1 is nearest (bigger, brighter, faster). */
	z: number;
	/** Radius in px at DPR 1, scaled by z. */
	size: number;
	/** Twinkle speed (rad/s-ish). */
	twinkleSpeed: number;
	/** Twinkle phase (0..2π). */
	twinklePhase: number;
	/** Twinkle amplitude 0..1 (fraction of base alpha). */
	twinkleAmp: number;
	/** Base alpha 0..1. */
	alpha: number;
	/** Tint — a CSS-friendly rgb() string, hot-to-cool. */
	tint: string;
}

/** Star tints — warm core to cool edge, by palette slot. */
export const STAR_TINTS = [
	"rgba(206, 220, 255, A)", // cool white
	"rgba(255, 246, 232, A)", // warm white
	"rgba(255, 216, 172, A)", // amber
	"rgba(186, 206, 255, A)", // ice blue
];

/** Star count for a canvas of `width × height` px (CSS pixels). */
export function starCount(width: number, height: number): number {
	const area = Math.max(0, width) * Math.max(0, height);
	const density = Math.round((area / 1_000_000) * STARS_PER_MPX);
	return Math.max(MIN_STARS, Math.min(MAX_STARS, density));
}

/** DPR clamp — never let the backdrop out-resolve the screen. */
export function clampDpr(dpr: number): number {
	if (!Number.isFinite(dpr) || dpr <= 0) return 1;
	return Math.min(dpr, MAX_DPR);
}

/**
 * Generate the star field. Deterministic for the same seed + size.
 * Stars carry a fractional position; the caller maps them onto the canvas.
 */
export function generateStars(seed: number, width: number, height: number): Star[] {
	const count = starCount(width, height);
	const rand = mulberry32(seed >>> 0);
	const stars: Star[] = [];
	for (let i = 0; i < count; i++) {
		const z = 0.15 + rand() * 0.85; // depth — near wins the draw order
		const tintSlot = Math.floor(rand() * STAR_TINTS.length);
		const size = (0.4 + z * 1.9) * (0.8 + rand() * 0.45);
		stars.push({
			x: rand(),
			y: rand(),
			z,
			size,
			twinkleSpeed: 0.6 + rand() * 1.3,
			twinklePhase: rand() * Math.PI * 2,
			twinkleAmp: 0.25 + rand() * 0.55,
			alpha: 0.35 + z * 0.55,
			tint: STAR_TINTS[tintSlot],
		});
	}
	// Far stars first so near ones draw on top.
	stars.sort((a, b) => a.z - b.z);
	return stars;
}

/**
 * Twinkle alpha for a star at time `t` (ms). Amplitude is clamped to [0, 1]
 * so the field never hard-blink.
 */
export function twinkleAlpha(star: Star, t: number): number {
	const phase = star.twinklePhase + (t / 1000) * star.twinkleSpeed;
	const wave = Math.sin(phase); // -1..1
	const alpha = star.alpha * (1 - star.twinkleAmp / 2 + (star.twinkleAmp * wave) / 2);
	return Math.max(0.08, Math.min(1, alpha));
}

/** Horizontal drift (px) for a star at time `t` (ms), scaled by depth. */
export function driftPx(star: Star, t: number, width: number): number {
	// Slow pan: depth 1 drifts at ~6 px/s, depth 0.15 at ~1.2 px/s.
	const speed = 1.2 + star.z * 4.8; // px/s at z=1
	const seconds = t / 1000;
	const drift = speed * seconds;
	// Wrap across the full width so the field never runs out of sky.
	const span = width + 40; // 20px margin each side
	const x = (star.x * span + drift) % span;
	return x - 20;
}
