/**
 * Deterministic parallax starfield + nebula glow for the Enhanced-Visuals
 * backdrop (docs/6-milestone-graphics.md §2). Pure Canvas 2D, zero DOM event
 * wiring — the component owns the rAF lifecycle and calls `start`/`stop`.
 *
 * Performance contract: star count scales with area (capped), DPR is capped
 * at 2, and the loop is a single rAF that the component pauses on
 * `visibilitychange` and cancels on unmount/mode-toggle.
 */

export interface StarfieldOptions {
	readonly canvas: HTMLCanvasElement;
	/** Deterministic star layout seed (same seed → same sky at any size). */
	readonly seed?: number;
}

export interface Starfield {
	/** Begin (or resume) the rAF loop. Idempotent while running. */
	start(): void;
	/** Cancel the rAF loop. Idempotent. */
	stop(): void;
	/** Re-measure the backing store after a resize. */
	resize(): void;
	readonly running: boolean;
}

interface Star {
	readonly x: number;
	readonly y: number;
	/** 0 = far/slow/dim, 2 = near/fast/bright. */
	readonly layer: number;
	readonly radius: number;
	readonly alpha: number;
	readonly twinklePhase: number;
	readonly twinkleSpeed: number;
}

interface Nebula {
	readonly x: number;
	readonly y: number;
	readonly radius: number;
	readonly color: string;
	readonly drift: number;
	readonly phase: number;
}

const LAYER_SPEED = [1.6, 4.2, 8.5] as const; // px per second, far → near
const DPR_CAP = 2;
const MIN_STARS = 110;
const MAX_STARS = 320;
const STARS_PER_PX2 = 1 / 5200;

/** Small fast deterministic PRNG (mulberry32). */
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

const NEBULA_DEFS: readonly { x: number; y: number; r: number; color: string }[] = [
	{ x: 0.22, y: 0.3, r: 0.42, color: "94, 58, 190" }, // violet
	{ x: 0.78, y: 0.62, r: 0.38, color: "28, 118, 152" }, // teal
	{ x: 0.55, y: 0.12, r: 0.3, color: "172, 52, 122" }, // magenta
	{ x: 0.12, y: 0.85, r: 0.34, color: "42, 74, 168" }, // deep blue
];

export function createStarfield(options: StarfieldOptions): Starfield {
	const { canvas } = options;
	const seed = options.seed ?? 0x5cace;
	const maybeCtx = canvas.getContext("2d");
	if (!maybeCtx) throw new Error("starfield: 2d context unavailable");
	// Rebinding through a const keeps the non-null narrowing inside closures.
	const ctx = maybeCtx;

	let stars: Star[] = [];
	let nebulae: Nebula[] = [];
	let width = 0;
	let height = 0;
	let rafId = 0;
	let running = false;
	let lastTime = 0;
	let elapsed = 0;

	function measure(): void {
		const dpr = Math.min(window.devicePixelRatio || 1, DPR_CAP);
		const rect = canvas.getBoundingClientRect();
		width = Math.max(1, Math.round(rect.width));
		height = Math.max(1, Math.round(rect.height));
		canvas.width = Math.round(width * dpr);
		canvas.height = Math.round(height * dpr);
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
	}

	function regenerate(): void {
		const rand = mulberry32(seed);
		const count = Math.round(
			Math.min(MAX_STARS, Math.max(MIN_STARS, width * height * STARS_PER_PX2)),
		);
		stars = Array.from({ length: count }, () => {
			const layer = rand() < 0.55 ? 0 : rand() < 0.75 ? 1 : 2;
			return {
				x: rand(),
				y: rand(),
				layer,
				radius: 0.5 + rand() * (layer === 2 ? 1.4 : layer === 1 ? 1.0 : 0.7),
				alpha: 0.35 + rand() * 0.6,
				twinklePhase: rand() * Math.PI * 2,
				twinkleSpeed: 0.4 + rand() * 1.6,
			};
		});
		nebulae = NEBULA_DEFS.map((def, i) => ({
			x: def.x,
			y: def.y,
			radius: def.r,
			color: def.color,
			drift: 6 + i * 3,
			phase: (i * 2.1) % (Math.PI * 2),
		}));
	}

	function draw(now: number): void {
		const dt = lastTime === 0 ? 0 : Math.min(0.05, (now - lastTime) / 1000);
		lastTime = now;
		elapsed += dt;

		ctx.clearRect(0, 0, width, height);

		// Nebula glow: slow-drifting radial gradients, additively soft.
		for (const neb of nebulae) {
			const cx = (neb.x + Math.sin(elapsed * 0.05 + neb.phase) * 0.015) * width;
			const cy = (neb.y + Math.cos(elapsed * 0.04 + neb.phase) * 0.012) * height;
			const radius =
				neb.radius * Math.max(width, height) * (1 + 0.04 * Math.sin(elapsed * 0.07 + neb.phase));
			const pulse = 0.065 + 0.025 * Math.sin(elapsed * 0.11 + neb.phase);
			const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
			gradient.addColorStop(0, `rgba(${neb.color}, ${pulse.toFixed(3)})`);
			gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
			ctx.fillStyle = gradient;
			ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
		}

		// Stars: three parallax layers drifting left at different speeds.
		for (const star of stars) {
			const speed = LAYER_SPEED[star.layer];
			const x = (((star.x * width - elapsed * speed) % width) + width) % width;
			const twinkle = 0.72 + 0.28 * Math.sin(elapsed * star.twinkleSpeed + star.twinklePhase);
			ctx.globalAlpha =
				star.alpha * twinkle * (star.layer === 0 ? 0.8 : star.layer === 1 ? 0.9 : 1);
			ctx.fillStyle = star.layer === 2 ? "#dbe7ff" : "#aebfe0";
			ctx.beginPath();
			ctx.arc(x, star.y * height, star.radius, 0, Math.PI * 2);
			ctx.fill();
		}
		ctx.globalAlpha = 1;
	}

	function frame(now: number): void {
		if (!running) return;
		draw(now);
		rafId = requestAnimationFrame(frame);
	}

	const api: Starfield = {
		start() {
			if (running) return;
			running = true;
			lastTime = 0; // avoid a dt spike after a visibility pause
			rafId = requestAnimationFrame(frame);
		},
		stop() {
			if (!running) return;
			running = false;
			cancelAnimationFrame(rafId);
			rafId = 0;
		},
		resize() {
			measure();
			regenerate();
			draw(performance.now());
		},
		get running() {
			return running;
		},
	};

	measure();
	regenerate();
	draw(performance.now());
	return api;
}
