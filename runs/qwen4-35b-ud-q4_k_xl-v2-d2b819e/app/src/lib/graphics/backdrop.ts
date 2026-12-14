/**
 * Parallax starfield + nebula renderer (Milestone 5) — pure TypeScript.
 * Renders into any 2D context; the owning component handles rAF, resize, DPR
 * and visibility. Stars drift on three parallax layers with twinkle; the
 * nebula is pre-rendered once per resize into an offscreen canvas and drifts
 * very slowly, so the per-frame cost stays a handful of `fillRect`s.
 *
 * A built-in performance guardrail sheds half the stars once if frame times
 * stay sluggish (`noteFrame`), keeping Enhanced Visuals at 60 FPS on modest
 * hardware instead of degrading the whole page.
 */

export interface StarfieldOptions {
	/** Multiplier on the star budget (used by quality scaling). */
	readonly density?: number;
}

interface Star {
	readonly x: number;
	readonly y: number;
	readonly layer: 0 | 1 | 2;
	readonly size: number;
	readonly baseAlpha: number;
	readonly twinkleSpeed: number;
	readonly twinklePhase: number;
	readonly color: string;
	readonly bright: boolean;
}

/** Drift speeds (px/s) and pointer-parallax depths (px) per layer, far → near. */
const LAYER_SPEED = [2.2, 4.6, 8.4] as const;
const LAYER_PARALLAX = [4, 9, 16] as const;

const STAR_COLORS = [
	"#ffffff",
	"#ffffff",
	"#ffffff",
	"#bae6fd",
	"#ddd6fe",
	"#a5f3fc",
	"#fef9c3",
] as const;

const NEBULA_BLEED = 90;

interface NebulaBlob {
	readonly x: number;
	readonly y: number;
	readonly r: number;
	readonly rgb: string;
	readonly alpha: number;
}

/** The same violet/cyan/magenta wash the CSS starfield uses, on canvas. */
const NEBULA_BLOBS: readonly NebulaBlob[] = [
	{ x: 0.72, y: 0.16, r: 0.5, rgb: "139, 92, 246", alpha: 0.16 },
	{ x: 0.16, y: 0.8, r: 0.42, rgb: "34, 211, 238", alpha: 0.12 },
	{ x: 0.5, y: 0.52, r: 0.36, rgb: "217, 70, 239", alpha: 0.08 },
	{ x: 0.88, y: 0.66, r: 0.3, rgb: "59, 130, 246", alpha: 0.1 },
];

function hash01(n: number): number {
	const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
	return x - Math.floor(x);
}

export class Starfield {
	private readonly options: StarfieldOptions;
	private stars: Star[] = [];
	private nebula: HTMLCanvasElement | null = null;
	private width = 0;
	private height = 0;
	/** Simulation clock in seconds. */
	private time = 0;
	private pointer = { x: 0, y: 0, targetX: 0, targetY: 0 };
	private frameEma = 16.7;
	private slowFrames = 0;
	private degraded = false;

	constructor(options: StarfieldOptions = {}) {
		this.options = options;
	}

	get starCount(): number {
		return this.stars.length;
	}

	/** True once the performance guardrail has shed stars. */
	get isDegraded(): boolean {
		return this.degraded;
	}

	resize(width: number, height: number): void {
		this.width = width;
		this.height = height;
		this.buildStars();
		this.buildNebula();
	}

	/** Pointer position in [-1, 1] on each axis; layers ease toward it. */
	setPointer(nx: number, ny: number): void {
		this.pointer.targetX = Math.max(-1, Math.min(1, nx));
		this.pointer.targetY = Math.max(-1, Math.min(1, ny));
	}

	/** Feed real frame times; sustained slowness sheds half the stars once. */
	noteFrame(dtMs: number): void {
		this.frameEma = this.frameEma * 0.95 + dtMs * 0.05;
		if (this.degraded) return;
		if (this.frameEma > 27) {
			this.slowFrames += 1;
			if (this.slowFrames > 90) {
				this.degraded = true;
				this.buildStars();
			}
		} else {
			this.slowFrames = Math.max(0, this.slowFrames - 1);
		}
	}

	update(dtMs: number): void {
		const dt = Math.min(dtMs, 64) / 1000;
		this.time += dt;
		const ease = Math.min(1, dt * 3);
		this.pointer.x += (this.pointer.targetX - this.pointer.x) * ease;
		this.pointer.y += (this.pointer.targetY - this.pointer.y) * ease;
	}

	private buildStars(): void {
		const area = this.width * this.height;
		const density = this.options.density ?? 1;
		const base = Math.round(area / 9000) * density * (this.degraded ? 0.5 : 1);
		const count = Math.max(this.degraded ? 40 : 70, Math.min(280, base));
		this.stars = [];
		for (let i = 0; i < count; i += 1) {
			const layer = (i % 3) as 0 | 1 | 2;
			this.stars.push({
				x: hash01(i * 7 + 2) * this.width,
				y: hash01(i * 11 + 3) * this.height,
				layer,
				size: 0.6 + hash01(i * 3 + 1) * (layer === 2 ? 1.5 : 1.0),
				baseAlpha: 0.35 + hash01(i * 13 + 4) * 0.55,
				twinkleSpeed: 0.6 + hash01(i * 17 + 5) * 2.2,
				twinklePhase: hash01(i * 19 + 6) * Math.PI * 2,
				color: STAR_COLORS[Math.floor(hash01(i * 23 + 7) * STAR_COLORS.length)]!,
				bright: hash01(i * 29 + 8) > 0.92,
			});
		}
	}

	/** Pre-render the nebula once per resize; skipped entirely without a DOM. */
	private buildNebula(): void {
		if (typeof document === "undefined") {
			this.nebula = null;
			return;
		}
		const width = this.width + NEBULA_BLEED * 2;
		const height = this.height + NEBULA_BLEED * 2;
		if (width <= 0 || height <= 0) return;
		const canvas = document.createElement("canvas");
		canvas.width = Math.round(width);
		canvas.height = Math.round(height);
		const ctx = canvas.getContext("2d");
		if (!ctx) {
			this.nebula = null;
			return;
		}
		for (const blob of NEBULA_BLOBS) {
			const cx = blob.x * width;
			const cy = blob.y * height;
			const radius = blob.r * Math.max(width, height) * 0.6;
			const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
			gradient.addColorStop(0, `rgba(${blob.rgb}, ${blob.alpha})`);
			gradient.addColorStop(1, `rgba(${blob.rgb}, 0)`);
			ctx.fillStyle = gradient;
			ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
		}
		this.nebula = canvas;
	}

	render(ctx: CanvasRenderingContext2D): void {
		if (this.width <= 0 || this.height <= 0) return;
		ctx.clearRect(0, 0, this.width, this.height);

		// Nebula first: slow autonomous drift plus a touch of pointer parallax.
		if (this.nebula) {
			const driftX = Math.sin(this.time * 0.05) * 10 - this.pointer.x * 6;
			const driftY = Math.cos(this.time * 0.04) * 8 - this.pointer.y * 5;
			ctx.globalAlpha = 0.9;
			ctx.drawImage(this.nebula, -NEBULA_BLEED + driftX, -NEBULA_BLEED + driftY);
			ctx.globalAlpha = 1;
		}

		// Stars, far → near: diagonal drift with wrap-around, plus twinkle.
		const spanX = this.width + 40;
		const spanY = this.height + 40;
		for (const star of this.stars) {
			const drift = this.time * LAYER_SPEED[star.layer];
			let x = (star.x - drift * 0.72) % spanX;
			if (x < 0) x += spanX;
			x -= 20;
			let y = (star.y - drift * 0.4) % spanY;
			if (y < 0) y += spanY;
			y -= 20;
			x += this.pointer.x * LAYER_PARALLAX[star.layer];
			y += this.pointer.y * LAYER_PARALLAX[star.layer];

			const twinkle = 0.7 + 0.3 * Math.sin(this.time * star.twinkleSpeed + star.twinklePhase);
			ctx.globalAlpha = star.baseAlpha * twinkle;
			ctx.fillStyle = star.color;
			if (star.bright) {
				// Bright stars get a soft core and diffraction cross.
				ctx.beginPath();
				ctx.arc(x, y, star.size, 0, Math.PI * 2);
				ctx.fill();
				ctx.globalAlpha = star.baseAlpha * twinkle * 0.45;
				ctx.fillRect(x - star.size * 3.2, y - 0.4, star.size * 6.4, 0.8);
				ctx.fillRect(x - 0.4, y - star.size * 3.2, 0.8, star.size * 6.4);
			} else {
				ctx.fillRect(x, y, star.size, star.size);
			}
		}
		ctx.globalAlpha = 1;
	}
}
