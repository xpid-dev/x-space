/**
 * Canvas effects engine (Milestone 5) — pure TypeScript, zero Svelte or DOM
 * imports at module scope. Owns the transient visual layer drawn over the
 * board: ship flight trails, wormhole warp bursts, Black Hole pull/vortex,
 * and Earth grant bursts. The view layer feeds it events and a clock; it
 * renders into any `CanvasRenderingContext2D`.
 *
 * The engine never decides *when* effects fire — `Board.svelte` schedules them
 * from settled engine transitions. It also hosts the shared rAF-loop registry
 * (`loops`) so tests can assert every animation loop is cleanly torn down.
 */

export interface FxPoint {
	readonly x: number;
	readonly y: number;
}

/** Trail sample lifetime (ms) and hard cap on buffered samples. */
const TRAIL_LIFE = 430;
const TRAIL_MAX = 72;
/** Burst lifetimes (ms) — generous enough for E2E attribute observation. */
const WARP_LIFE = 1150;
const EARTH_LIFE = 900;
const PULL_LIFE = 800;
const VORTEX_PARTICLES = 26;

type BurstKind = "warp" | "earth" | "pull";

interface Burst {
	readonly kind: BurstKind;
	readonly born: number;
	readonly from: FxPoint;
	readonly to: FxPoint | null;
}

interface TrailSample {
	x: number;
	y: number;
	born: number;
}

interface VortexParticle {
	angle: number;
	radius: number;
	spin: number;
	size: number;
}

function burstLife(kind: BurstKind): number {
	return kind === "warp" ? WARP_LIFE : kind === "earth" ? EARTH_LIFE : PULL_LIFE;
}

function clamp01(value: number): number {
	return value < 0 ? 0 : value > 1 ? 1 : value;
}

function easeOutCubic(p: number): number {
	return 1 - (1 - p) ** 3;
}

/** Deterministic hash → [0,1): streak/particle variety without Math.random flakiness. */
function hash01(n: number): number {
	const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
	return x - Math.floor(x);
}

export class FxEngine {
	/** Shared registry: how many rAF loops are currently running (test seam). */
	loops = 0;

	private sampler: (() => FxPoint | null) | null = null;
	private trailColor = "#e2e8f0";
	private trail: TrailSample[] = [];
	private bursts: Burst[] = [];
	private vortexCenter: FxPoint | null = null;
	private vortexIntensity = 1;
	private vortexParticles: VortexParticle[] = [];
	private now = 0;
	private lastTick = 0;

	/** Bookkeeping for the shared loop registry; clamped so counts never go negative. */
	trackLoop(delta: number): void {
		this.loops = Math.max(0, this.loops + delta);
	}

	/** Start sampling a moving token each tick; `color` tints the trail. */
	beginFlight(sampler: () => FxPoint | null, color: string): void {
		this.sampler = sampler;
		this.trailColor = color;
	}

	/** Stop sampling; existing trail samples fade out on their own. */
	endFlight(): void {
		this.sampler = null;
	}

	/** Hyperspace streaks + flash for a 7 ↔ 21 wormhole jump. */
	warpBurst(from: FxPoint, to: FxPoint): void {
		this.bursts.push({ kind: "warp", born: this.now, from, to });
	}

	/** Green ring + sparks for an Earth mission-grant flyby. */
	earthBurst(center: FxPoint): void {
		this.bursts.push({ kind: "earth", born: this.now, from: center, to: null });
	}

	/** One-shot inward spiral when a ship is captured by the Black Hole. */
	blackHolePull(center: FxPoint): void {
		this.bursts.push({ kind: "pull", born: this.now, from: center, to: null });
	}

	/** Ambient swirling vortex over the Black Hole while ships are trapped. */
	setVortex(center: FxPoint | null, intensity = 1): void {
		if (center === null) {
			this.vortexCenter = null;
			this.vortexParticles = [];
			this.vortexIntensity = 1;
			return;
		}
		const prev = this.vortexCenter;
		if (!prev || prev.x !== center.x || prev.y !== center.y) {
			this.vortexParticles = [];
			for (let i = 0; i < VORTEX_PARTICLES; i += 1) {
				this.vortexParticles.push({
					angle: hash01(i * 3 + 1) * Math.PI * 2,
					radius: 6 + hash01(i * 7 + 2) * 20,
					spin: 1.6 + hash01(i * 11 + 3) * 2.6,
					size: 0.8 + hash01(i * 13 + 4) * 1.4,
				});
			}
		}
		this.vortexCenter = center;
		this.vortexIntensity = intensity;
	}

	/** Advance simulation to `now` (ms). Culls expired effects, samples the trail. */
	tick(now: number): void {
		const dt = Math.min(Math.max(now - this.lastTick, 0), 64);
		this.lastTick = now;
		this.now = now;

		if (this.sampler) {
			const point = this.sampler();
			if (point) this.trail.push({ x: point.x, y: point.y, born: now });
		}
		while (this.trail.length > 0 && now - this.trail[0]!.born > TRAIL_LIFE) {
			this.trail.shift();
		}
		if (this.trail.length > TRAIL_MAX) {
			this.trail.splice(0, this.trail.length - TRAIL_MAX);
		}

		this.bursts = this.bursts.filter((burst) => now - burst.born < burstLife(burst.kind));

		if (this.vortexCenter) {
			const seconds = dt / 1000;
			for (const particle of this.vortexParticles) {
				// Inner particles orbit faster (Keplerian feel) and slowly fall in.
				particle.angle += particle.spin * seconds * (26 / Math.max(particle.radius, 6));
				particle.radius -= 6.5 * seconds;
				if (particle.radius < 3) {
					particle.radius = 20 + hash01(particle.angle * 91.7 + particle.spin) * 8;
				}
			}
		}
	}

	/** Kinds of effect currently alive — the DOM observability hook for E2E. */
	activeKinds(): string[] {
		const kinds: string[] = [];
		if (this.trail.length > 1) kinds.push("trail");
		if (this.vortexCenter) kinds.push("vortex");
		for (const burst of this.bursts) {
			if (!kinds.includes(burst.kind)) kinds.push(burst.kind);
		}
		return kinds;
	}

	/** Full teardown: drop every effect and sampler (mode toggle / unmount). */
	clear(): void {
		this.sampler = null;
		this.trail = [];
		this.bursts = [];
		this.vortexCenter = null;
		this.vortexParticles = [];
		this.vortexIntensity = 1;
	}

	render(ctx: CanvasRenderingContext2D, width: number, height: number): void {
		if (width <= 0 || height <= 0) return;
		ctx.clearRect(0, 0, width, height);
		if (this.trail.length > 1) this.renderTrail(ctx);
		if (this.vortexCenter) this.renderVortex(ctx);
		for (const burst of this.bursts) {
			const progress = clamp01((this.now - burst.born) / burstLife(burst.kind));
			if (burst.kind === "warp") this.renderWarp(ctx, burst, progress, width, height);
			else if (burst.kind === "earth") this.renderEarth(ctx, burst.from, progress);
			else this.renderPull(ctx, burst.from, progress);
		}
	}

	/** Two-pass polyline (soft halo + bright core) — no shadowBlur, stays fast. */
	private renderTrail(ctx: CanvasRenderingContext2D): void {
		const points = this.trail;
		ctx.lineCap = "round";
		ctx.lineJoin = "round";
		for (const pass of [
			{ width: 5.5, alpha: 0.16 },
			{ width: 2.2, alpha: 0.7 },
		] as const) {
			ctx.strokeStyle = this.trailColor;
			for (let i = 1; i < points.length; i += 1) {
				const age = this.now - points[i]!.born;
				const fade = Math.max(0, 1 - age / TRAIL_LIFE);
				if (fade <= 0) continue;
				const recency = i / points.length;
				ctx.globalAlpha = fade * pass.alpha * recency;
				ctx.lineWidth = pass.width * (0.35 + 0.65 * recency);
				ctx.beginPath();
				ctx.moveTo(points[i - 1]!.x, points[i - 1]!.y);
				ctx.lineTo(points[i]!.x, points[i]!.y);
				ctx.stroke();
			}
		}
		// Head glow: three concentric discs — the cheapest possible bloom.
		const head = points[points.length - 1]!;
		ctx.fillStyle = this.trailColor;
		for (const [radius, alpha] of [
			[7, 0.12],
			[4.5, 0.22],
			[2.4, 0.5],
		] as const) {
			ctx.globalAlpha = alpha;
			ctx.beginPath();
			ctx.arc(head.x, head.y, radius, 0, Math.PI * 2);
			ctx.fill();
		}
		ctx.globalAlpha = 1;
	}

	private renderWarp(
		ctx: CanvasRenderingContext2D,
		burst: Burst,
		progress: number,
		width: number,
		height: number,
	): void {
		const from = burst.from;
		const to = burst.to ?? burst.from;

		// Hyperspace flash across the whole board (very brief, double-decay).
		if (progress < 0.3) {
			const flash = 1 - progress / 0.3;
			ctx.globalAlpha = 0.22 * flash * flash;
			ctx.fillStyle = "#e9d5ff";
			ctx.fillRect(0, 0, width, height);
		}

		// Streaks racing along the jump axis, additive for a light-trail feel.
		ctx.globalCompositeOperation = "lighter";
		const dx = to.x - from.x;
		const dy = to.y - from.y;
		const length = Math.hypot(dx, dy) || 1;
		const px = -dy / length;
		const py = dx / length;
		ctx.lineCap = "round";
		for (let i = 0; i < 12; i += 1) {
			const offset = (hash01(i * 17 + 5) - 0.5) * 72;
			const q = clamp01((progress - hash01(i * 23 + 9) * 0.12) / 0.55);
			if (q <= 0 || q >= 1) continue;
			const tail = Math.max(q - 0.22, 0);
			ctx.globalAlpha = (1 - q) * 0.55;
			ctx.strokeStyle = i % 3 === 0 ? "#f0abfc" : "#c084fc";
			ctx.lineWidth = 1.6;
			ctx.beginPath();
			ctx.moveTo(from.x + px * offset + dx * tail, from.y + py * offset + dy * tail);
			ctx.lineTo(from.x + px * offset + dx * q, from.y + py * offset + dy * q);
			ctx.stroke();
		}
		ctx.globalCompositeOperation = "source-over";

		// Collapsing ring at the mouth, expanding ring at the exit.
		this.ring(
			ctx,
			from.x,
			from.y,
			64 * (1 - easeOutCubic(Math.min(progress / 0.7, 1))),
			(1 - progress) * 0.7,
			"#c084fc",
			2.2,
		);
		this.ring(
			ctx,
			to.x,
			to.y,
			8 + 78 * easeOutCubic(progress),
			(1 - progress) * 0.85,
			"#e9d5ff",
			2.4,
		);
		ctx.globalAlpha = 1;
	}

	private renderEarth(ctx: CanvasRenderingContext2D, center: FxPoint, progress: number): void {
		const fade = 1 - progress;
		this.ring(ctx, center.x, center.y, 6 + 64 * easeOutCubic(progress), fade * 0.9, "#34d399", 2.2);
		this.ring(ctx, center.x, center.y, 4 + 34 * easeOutCubic(progress), fade * 0.5, "#a7f3d0", 1.2);
		ctx.fillStyle = "#6ee7b7";
		for (let i = 0; i < 8; i += 1) {
			const angle = (i / 8) * Math.PI * 2 + 0.4;
			const dist = 8 + 42 * easeOutCubic(progress);
			ctx.globalAlpha = fade * 0.85;
			ctx.beginPath();
			ctx.arc(
				center.x + Math.cos(angle) * dist,
				center.y + Math.sin(angle) * dist,
				1.8 * fade + 0.4,
				0,
				Math.PI * 2,
			);
			ctx.fill();
		}
		ctx.globalAlpha = 1;
	}

	/** One-shot capture: three spiral arms winding into a darkening core. */
	private renderPull(ctx: CanvasRenderingContext2D, center: FxPoint, progress: number): void {
		const fade = 1 - progress;
		ctx.lineCap = "round";
		for (let arm = 0; arm < 3; arm += 1) {
			const start = (arm / 3) * Math.PI * 2 + progress * Math.PI * 3;
			const radius = 58 * (1 - easeOutCubic(progress) * 0.88);
			ctx.globalAlpha = fade * 0.7;
			ctx.strokeStyle = arm === 1 ? "#c4b5fd" : "#8b5cf6";
			ctx.lineWidth = 2;
			ctx.beginPath();
			ctx.arc(center.x, center.y, radius, start, start + 1.5);
			ctx.stroke();
		}
		ctx.globalAlpha = fade * 0.55;
		ctx.fillStyle = "#0c0518";
		ctx.beginPath();
		ctx.arc(center.x, center.y, 5 + 12 * progress, 0, Math.PI * 2);
		ctx.fill();
		ctx.globalAlpha = 1;
	}

	/** Ambient event-horizon vortex: accretion arcs + infalling particles. */
	private renderVortex(ctx: CanvasRenderingContext2D): void {
		const center = this.vortexCenter;
		if (!center) return;
		const time = this.now / 1000;
		const boost = Math.min(this.vortexIntensity, 2);

		// Soft accretion halo.
		ctx.globalAlpha = 0.1 * boost;
		ctx.strokeStyle = "#a78bfa";
		ctx.lineWidth = 9;
		ctx.beginPath();
		ctx.arc(center.x, center.y, 17, 0, Math.PI * 2);
		ctx.stroke();

		// Three rotating arcs at different radii and speeds.
		const arcs = [
			{ radius: 12, speed: 1.9, color: "#c084fc", width: 1.8 },
			{ radius: 17, speed: -1.2, color: "#8b5cf6", width: 2.2 },
			{ radius: 22, speed: 0.8, color: "#67e8f9", width: 1.4 },
		];
		for (const arc of arcs) {
			const start = time * arc.speed;
			ctx.globalAlpha = 0.55;
			ctx.strokeStyle = arc.color;
			ctx.lineWidth = arc.width;
			ctx.beginPath();
			ctx.arc(center.x, center.y, arc.radius, start, start + 2.1);
			ctx.stroke();
		}

		// Infalling particles on a tilted (elliptical) disc reads as depth.
		ctx.fillStyle = "#ddd6fe";
		for (const particle of this.vortexParticles) {
			const x = center.x + Math.cos(particle.angle) * particle.radius;
			const y = center.y + Math.sin(particle.angle) * particle.radius * 0.82;
			const near = 1 - particle.radius / 28;
			ctx.globalAlpha = 0.25 + 0.55 * Math.max(near, 0);
			ctx.beginPath();
			ctx.arc(x, y, particle.size, 0, Math.PI * 2);
			ctx.fill();
		}
		ctx.globalAlpha = 1;
	}

	private ring(
		ctx: CanvasRenderingContext2D,
		x: number,
		y: number,
		radius: number,
		alpha: number,
		color: string,
		width: number,
	): void {
		if (radius <= 0 || alpha <= 0) return;
		ctx.globalAlpha = Math.min(alpha, 1);
		ctx.strokeStyle = color;
		ctx.lineWidth = width;
		ctx.beginPath();
		ctx.arc(x, y, radius, 0, Math.PI * 2);
		ctx.stroke();
	}
}

/** The single shared effects engine the board view layer drives. */
export const fx = new FxEngine();
