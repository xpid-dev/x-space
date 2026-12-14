/**
 * Canvas 2D starfield engine for the Enhanced Visuals backdrop (Milestone 5).
 *
 * The whole effect is ONE `requestAnimationFrame` loop driving ONE canvas:
 * - Stars are time-parametric (`pos = (seed + speed·t) mod w`), so a paused
 *   loop resumes at a coherent phase and a resize rebuilds state from scratch
 *   (the classic "stars array grows on every resize" leak cannot happen).
 * - Depth comes from speed: far stars crawl, near stars streak past (parallax).
 * - The nebula is pre-rendered ONCE into a half-scale offscreen buffer and
 *   blitted per frame — no per-frame gradient construction.
 *
 * Everything DOM-facing sits behind `createStarfield`, so the engine stays a
 * plain factory the view layer can own — created inside a `$effect` and
 * destroyed on teardown (mode toggle / unmount) alongside its rAF loop.
 */

import { mulberry32 } from "$lib/engine/rng";

/* --------------------------------- the strata -------------------------------- */

/** Wrapped coordinate space: 0–104 % of the canvas box (2 % margin each side). */
const SPAN = 104;
const MARGIN = 2;

/** Crawl → drift → streak: speed is %width/s, size is CSS px, alpha is peak. */
const STRATA = [
	{ speed: 1.1, size: 0.9, alpha: 0.35, rate: 0.9 },
	{ speed: 2.2, size: 1.2, alpha: 0.55, rate: 1.4 },
	{ speed: 3.6, size: 1.5, alpha: 0.85, rate: 2.1 },
] as const;

/** Shared drift heading (canvas screen space): a slow banking glide left/down. */
const DRIFT_ANGLE = Math.PI * 1.17;

/** Batched colour passes: index 0 = cold white, then faint cyan / amber accents. */
const TINTS = ["rgba(226, 232, 240, 0.9)", "rgba(125, 211, 252, 0.85)", "rgba(251, 191, 36, 0.8)"];

/* ----------------------------------- the scene ---------------------------------- */

interface Star {
	/** Seed position, % of the canvas box (x from the left, y from the top). */
	x: number;
	y: number;
	/** Dot diameter in CSS px. */
	d: number;
	/** Drift speed, % of the box width per second. */
	v: number;
	/** Peak alpha (twinkled around ±40 %). */
	a: number;
	/** Twinkle phase (rad) and rate (Hz-ish). */
	ph: number;
	tr: number;
	/** Index into TINTS. */
	t: number;
}

export interface StarfieldOptions {
	/** Device-pixel-ratio ceiling (1 on low-power devices, 2 elsewhere). */
	dprCap: number;
	/** Treat the device as low-power (sparse starfield, gentle drift). */
	lowPower: boolean;
}

export interface StarfieldScene {
	/** Resize the backing store to the element box; rebuilds the starfield. True if anything changed. */
	resize(): boolean;
	/** Paint the entire frame at simulation time `time` (ms, monotonic clock). */
	paint(time: number): void;
	/** Release every buffer (a later `paint` is a safe no-op). */
	destroy(): void;
}

/** One-time nebula bake at HALF resolution — soft gradients do not need DPI. */
function makeNebula(
	wCss: number,
	hCss: number,
	dpr: number,
	seed: number,
): HTMLCanvasElement | null {
	const scale = dpr / 2;
	const w = Math.max(2, Math.ceil(wCss * scale));
	const h = Math.max(2, Math.ceil(hCss * scale));
	const buffer = document.createElement("canvas");
	buffer.width = w;
	buffer.height = h;
	const ctx = buffer.getContext("2d");
	if (ctx === null) return null;
	const rng = mulberry32(seed);
	const blobs = [
		{ c: "21, 94, 117", r: 0.42, a: 0.34 }, // deep teal — the --primary accent
		{ c: "30, 58, 138", r: 0.46, a: 0.3 }, //  nebula blue
		{ c: "67, 40, 110", r: 0.38, a: 0.22 }, //  dim violet
	];
	for (const blob of blobs) {
		const cx = (0.12 + rng() * 0.76) * w;
		const cy = (0.1 + rng() * 0.8) * h;
		const r = blob.r * Math.max(w, h) * (0.55 + rng() * 0.4);
		const grad = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
		grad.addColorStop(0, `rgba(${blob.c}, ${blob.a})`);
		grad.addColorStop(1, "rgba(0, 0, 0, 0)");
		ctx.fillStyle = grad;
		ctx.fillRect(0, 0, w, h);
	}
	// A faint "galactic plane" raking across the void.
	const band = ctx.createLinearGradient(0, h * 0.18, w, h * 0.62);
	band.addColorStop(0, "rgba(125, 211, 252, 0)");
	band.addColorStop(0.5, "rgba(125, 211, 252, 0.06)");
	band.addColorStop(1, "rgba(125, 211, 252, 0)");
	ctx.fillStyle = band;
	ctx.fillRect(0, 0, w, h);
	return buffer;
}

/**
 * Build the backdrop for one canvas element, or return `null` when the device
 * has no usable Canvas 2D backend. Coordinates stay in % of the canvas box
 * until paint time, so one build serves any viewport (resizes only rebuild
 * buffers, never grow them).
 */
export function createStarfield(
	canvas: HTMLCanvasElement,
	{ dprCap, lowPower }: StarfieldOptions,
): StarfieldScene | null {
	const ctx = canvas.getContext("2d");
	if (ctx === null) return null;

	// A constant seed keeps the sky identical across reloads (and screenshots
	// diff-able); randomness here is set dressing, never a game rule.
	const rng = mulberry32(0x5ce6);

	let wCss = 0;
	let hCss = 0;
	let dpr = 1;
	let stars: Star[] = [];
	let nebula: HTMLCanvasElement | null = null;

	const build = (): void => {
		const area = wCss * hCss;
		if (area <= 0) {
			stars = [];
			nebula = null;
			return;
		}
		// Area-scaled density, hard-capped so even a desktop viewport keeps a
		// bounded per-frame draw budget (the 60 FPS guardrail).
		const density = lowPower ? 52 : 118;
		const count = Math.max(48, Math.min(lowPower ? 90 : 200, Math.round(area / density)));
		const speedScale = lowPower ? 0.55 : 1;
		stars = [];
		for (let i = 0; i < count; i++) {
			const stratum = stratumAt(i);
			stars.push({
				x: rng() * SPAN - MARGIN,
				y: rng() * SPAN - MARGIN,
				d: stratum.size * (1.1 + rng() * 1.1),
				v: stratum.speed * (0.75 + rng() * 0.5) * speedScale,
				a: stratum.alpha * (0.55 + rng() * 0.45),
				ph: rng() * Math.PI * 2,
				tr: stratum.rate * (0.7 + rng() * 0.6),
				t: rng() < 0.05 ? (rng() < 0.55 ? 1 : 2) : 0,
			});
		}
		nebula = makeNebula(wCss, hCss, dpr, 0x9e377);
	};

	function stratumAt(i: number): (typeof STRATA)[number] {
		// 55 % far, 30 % mid, 15 % near — depth reads before motion does.
		return i % 20 < 11
			? (STRATA[0] as (typeof STRATA)[number])
			: i % 20 < 15
				? (STRATA[1] as (typeof STRATA)[number])
				: (STRATA[2] as (typeof STRATA)[number]);
	}

	return {
		resize(): boolean {
			const box = canvas.getBoundingClientRect();
			const nextDpr = Math.min(dprCap, window.devicePixelRatio ?? 1);
			if (Math.abs(box.width - wCss) < 1 && Math.abs(box.height - hCss) < 1 && nextDpr === dpr) {
				return false;
			}
			wCss = Math.max(0, Math.round(box.width));
			hCss = Math.max(0, Math.round(box.height));
			dpr = nextDpr;
			canvas.width = Math.max(1, Math.round(wCss * dpr));
			canvas.height = Math.max(1, Math.round(hCss * dpr));
			build();
			return true;
		},

		paint(time: number): void {
			if (wCss <= 0 || hCss <= 0 || stars.length === 0) return;
			const t = time / 1000;
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			ctx.clearRect(0, 0, wCss, hCss);

			// Layer 0: the slow, dim nebula glow (one blit, gently pulsing).
			if (nebula !== null) {
				ctx.globalAlpha = lowPower ? 0.4 : 0.54 + 0.16 * Math.sin(t * 0.11);
				ctx.drawImage(nebula, 0, 0, wCss, hCss);
			}

			// Layers 1+: parallax stars, batched per tint so the per-star work
			// stays a `globalAlpha` write + one `fillRect`.
			const drift = 1.35; // %width/s shared drift, strata-scaled per star
			const dx = Math.cos(DRIFT_ANGLE) * drift;
			const dy = -Math.sin(DRIFT_ANGLE) * drift;
			const scaleX = wCss / 100;
			const scaleY = hCss / 100;
			for (let pass = 0; pass < TINTS.length; pass++) {
				ctx.fillStyle = TINTS[pass] as string;
				for (const star of stars) {
					if (star.t !== pass) continue;
					const shift = star.v * t;
					const sx = (((star.x + dx * shift) % SPAN) + SPAN) % SPAN;
					const sy = (((star.y + dy * shift * 0.62) % SPAN) + SPAN) % SPAN;
					ctx.globalAlpha = star.a * (0.6 + 0.4 * Math.sin(t * star.tr + star.ph));
					ctx.fillRect(sx * scaleX, sy * scaleY, star.d, star.d);
				}
			}
			ctx.globalAlpha = 1;
		},

		destroy(): void {
			stars = [];
			nebula = null;
			wCss = 0;
			hCss = 0;
		},
	};
}
