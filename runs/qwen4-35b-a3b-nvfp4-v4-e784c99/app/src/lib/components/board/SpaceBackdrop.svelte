<script lang="ts">
	/**
	 * M5 Enhanced Visuals backdrop (docs/6-milestone-graphics.md §2):
	 * a lightweight <canvas> starfield — three parallax drift layers with
	 * pointer parallax, pre-rendered nebula glow + faint orbital rings, and
	 * the Wormhole / Black Hole / Earth Flyby set-piece FX painted over the
	 * board's void. One rAF loop; paused on visibilitychange; the loop,
	 * pointer listener, and visibility listener are all torn down on
	 * unmount (toggling back to Classic unmounts this component).
	 */
	import { gameStore } from "$lib/stores/game.svelte";
	import { computeMetrics, ringToCell } from "./geometry";

	let { w, h }: { w: number; h: number } = $props();

	let canvasEl = $state<HTMLCanvasElement | null>(null);

	// FX mirror — the frame loop reads these locals; the store is only read
	// inside the mirror effect (a reactive context).
	let fxKind = $state<"none" | "warp" | "capture">("none");
	let warpPair = $state<{ from: number; to: number } | null>(null);
	let flybyActive = $state(false);
	let fxStartedAt = 0;
	let flybyStartedAt = 0;

	$effect(() => {
		const kind = gameStore.fx ?? "none";
		if (kind !== fxKind) fxStartedAt = performance.now();
		if (gameStore.flybyActive && !flybyActive) flybyStartedAt = performance.now();
		fxKind = kind;
		warpPair = gameStore.warpPair;
		flybyActive = gameStore.flybyActive;
	});

	const TAU = Math.PI * 2;
	interface LayerCfg {
		speed: number;
		parallax: number;
		rMin: number;
		rMax: number;
		alpha: number;
		share: number;
	}
	const LAYERS: LayerCfg[] = [
		{ speed: 2.0, parallax: 3, rMin: 0.4, rMax: 0.9, alpha: 0.5, share: 0.5 },
		{ speed: 4.5, parallax: 7, rMin: 0.6, rMax: 1.3, alpha: 0.7, share: 0.3 },
		{ speed: 8.0, parallax: 12, rMin: 0.9, rMax: 1.8, alpha: 0.95, share: 0.2 },
	];
	const STAR_TINTS: readonly string[] = [
		"#e9eefb", "#e9eefb", "#e9eefb", "#e9eefb", "#e9eefb", "#e9eefb", "#e9eefb",
		"#4be1ff", "#4be1ff", "#8f7bff", "#ffb84d",
	];

	interface Star {
		x: number;
		y: number;
		r: number;
		a: number;
		phase: number;
		tw: number;
		cfg: LayerCfg;
		color: string;
	}

	function pickTint(): string {
		return STAR_TINTS[Math.floor(Math.random() * STAR_TINTS.length)] ?? "#e9eefb";
	}

	function tileCenter(index: number, width: number, height: number): { x: number; y: number } {
		const metrics = computeMetrics(width, height);
		const cell = ringToCell(index);
		return {
			x: cell.col * (metrics.cellW + metrics.gap) + metrics.cellW / 2,
			y: cell.row * (metrics.cellH + metrics.gap) + metrics.cellH / 2,
		};
	}

	function makeNebula(width: number, height: number): HTMLCanvasElement | null {
		const neb = document.createElement("canvas");
		neb.width = Math.max(1, Math.round(width));
		neb.height = Math.max(1, Math.round(height));
		const ctx = neb.getContext("2d");
		if (!ctx) return null;
		const min = Math.min(width, height);
		const blobs: Array<[number, number, number, string, number]> = [
			[0.24, 0.3, 0.42, "143, 123, 255", 0.13],
			[0.78, 0.24, 0.36, "75, 225, 255", 0.1],
			[0.7, 0.82, 0.4, "255, 92, 119", 0.06],
			[0.16, 0.85, 0.3, "79, 227, 165", 0.05],
		];
		for (const [fx, fy, fr, rgb, alpha] of blobs) {
			const g = ctx.createRadialGradient(fx * width, fy * height, 0, fx * width, fy * height, fr * min);
			g.addColorStop(0, `rgba(${rgb}, ${alpha})`);
			g.addColorStop(1, `rgba(${rgb}, 0)`);
			ctx.fillStyle = g;
			ctx.fillRect(0, 0, width, height);
		}
		// Faint concentric orbital rings around the board center.
		ctx.strokeStyle = "rgba(75, 225, 255, 0.05)";
		ctx.lineWidth = 1;
		for (const rf of [0.18, 0.3, 0.42]) {
			ctx.beginPath();
			ctx.arc(width / 2, height / 2, rf * min, 0, TAU);
			ctx.stroke();
		}
		return neb;
	}

	$effect(() => {
		const canvas = canvasEl;
		if (!canvas || w < 40 || h < 40) return;
		const ctx = canvas.getContext("2d");
		if (!ctx) return;

		const dpr = Math.min(window.devicePixelRatio || 1, 2);
		canvas.width = Math.round(w * dpr);
		canvas.height = Math.round(h * dpr);
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

		const nebula = makeNebula(w, h);
		const total = Math.min(260, Math.max(60, Math.round((w * h) / 7000)));
		const stars: Star[] = [];
		for (const cfg of LAYERS) {
			const count = Math.round(total * cfg.share);
			for (let i = 0; i < count; i += 1) {
				stars.push({
					x: Math.random() * w,
					y: Math.random() * h,
					r: cfg.rMin + Math.random() * (cfg.rMax - cfg.rMin),
					a: cfg.alpha * (0.6 + Math.random() * 0.4),
					phase: Math.random() * TAU,
					tw: 0.5 + Math.random() * 1.5,
					cfg,
					color: pickTint(),
				});
			}
		}

		// Pointer parallax target (-1..1), eased toward in the frame loop.
		let targetX = 0;
		let targetY = 0;
		let easeX = 0;
		let easeY = 0;
		const onPointer = (event: PointerEvent): void => {
			targetX = (event.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
			targetY = (event.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
		};
		window.addEventListener("pointermove", onPointer, { passive: true });

		let raf = 0;
		let last = performance.now();
		let running = false;

		const drawWarp = (now: number): void => {
			const pair = warpPair;
			if (!pair) return;
			const a = tileCenter(pair.from, w, h);
			const b = tileCenter(pair.to, w, h);
			const p = Math.min(1, (now - fxStartedAt) / 850);
			const env = p < 0.15 ? p / 0.15 : p > 0.85 ? (1 - p) / 0.15 : 1;
			// Streak: soft wide glow + crisp violet→cyan core.
			const grad = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
			grad.addColorStop(0, "rgba(143, 123, 255, 0)");
			grad.addColorStop(0.2, `rgba(143, 123, 255, ${0.85 * env})`);
			grad.addColorStop(0.8, `rgba(75, 225, 255, ${0.85 * env})`);
			grad.addColorStop(1, "rgba(75, 225, 255, 0)");
			ctx.lineCap = "round";
			ctx.strokeStyle = grad;
			ctx.lineWidth = 7;
			ctx.globalAlpha = 0.35;
			ctx.beginPath();
			ctx.moveTo(a.x, a.y);
			ctx.lineTo(b.x, b.y);
			ctx.stroke();
			ctx.lineWidth = 2.2;
			ctx.globalAlpha = 1;
			ctx.stroke();
			// Comet head racing A → B.
			if (p < 0.7) {
				const t = 1 - Math.pow(1 - Math.min(1, p / 0.65), 3);
				const hx = a.x + (b.x - a.x) * t;
				const hy = a.y + (b.y - a.y) * t;
				const glow = ctx.createRadialGradient(hx, hy, 0, hx, hy, 14);
				glow.addColorStop(0, `rgba(196, 240, 255, ${0.9 * env})`);
				glow.addColorStop(1, "rgba(196, 240, 255, 0)");
				ctx.fillStyle = glow;
				ctx.beginPath();
				ctx.arc(hx, hy, 14, 0, TAU);
				ctx.fill();
			}
			// Arrival shockwave at B + exit ripple at A.
			const qb = Math.max(0, Math.min(1, (p - 0.45) / 0.55));
			if (qb > 0) {
				ctx.strokeStyle = `rgba(75, 225, 255, ${(1 - qb) * 0.9 * env})`;
				ctx.lineWidth = 2.5;
				ctx.beginPath();
				ctx.arc(b.x, b.y, 6 + 42 * qb, 0, TAU);
				ctx.stroke();
			}
			const qa = Math.min(1, p / 0.4);
			if (qa > 0 && qa < 1) {
				ctx.strokeStyle = `rgba(143, 123, 255, ${(1 - qa) * 0.8 * env})`;
				ctx.lineWidth = 2;
				ctx.beginPath();
				ctx.arc(a.x, a.y, 4 + 22 * qa, 0, TAU);
				ctx.stroke();
			}
			ctx.globalAlpha = 1;
		};

		const drawCapture = (now: number): void => {
			const c = tileCenter(gameStore.captureAt ?? 14, w, h);
			const t = (now - fxStartedAt) / 1000;
			// Pulsing event-horizon core.
			const coreR = 9 + 2.5 * Math.sin(t * 6);
			const core = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, coreR * 2.4);
			core.addColorStop(0, "rgba(255, 92, 119, 0.55)");
			core.addColorStop(0.55, "rgba(255, 184, 77, 0.22)");
			core.addColorStop(1, "rgba(255, 92, 119, 0)");
			ctx.fillStyle = core;
			ctx.beginPath();
			ctx.arc(c.x, c.y, coreR * 2.4, 0, TAU);
			ctx.fill();
			// Tilted accretion arcs (counter-rotating, flattened in Z).
			for (let i = 0; i < 3; i += 1) {
				ctx.save();
				ctx.translate(c.x, c.y);
				ctx.rotate(t * (1.1 + i * 0.35) * (i % 2 === 0 ? 1 : -1) + i * 2.1);
				ctx.scale(1, 0.42);
				ctx.strokeStyle = i % 2 === 0 ? "rgba(255, 92, 119, 0.6)" : "rgba(255, 184, 77, 0.5)";
				ctx.lineWidth = 2;
				ctx.beginPath();
				ctx.arc(0, 0, 15 + i * 7, 0.3, Math.PI - 0.3);
				ctx.stroke();
				ctx.restore();
			}
			// Infall spiral particles.
			for (let i = 0; i < 12; i += 1) {
				const s = (t * 0.85 + i / 12) % 1;
				const angle = t * 2.4 + i * (TAU / 12) + s * 3;
				const r = 34 * (1 - s) + 4;
				ctx.fillStyle = i % 3 === 0 ? "rgba(255, 184, 77, 0.8)" : "rgba(255, 92, 119, 0.7)";
				ctx.globalAlpha = s < 0.12 ? s / 0.12 : 1 - s * 0.7;
				ctx.beginPath();
				ctx.arc(c.x + Math.cos(angle) * r, c.y + Math.sin(angle) * r * 0.6, 1.4, 0, TAU);
				ctx.fill();
			}
			ctx.globalAlpha = 1;
		};

		const drawFlyby = (now: number): void => {
			const p = Math.min(1, (now - flybyStartedAt) / 700);
			const c = tileCenter(0, w, h);
			for (const [delay, maxR] of [
				[0, 44],
				[0.25, 30],
			] as const) {
				const q = Math.max(0, Math.min(1, (p - delay) / (1 - delay)));
				if (q <= 0) continue;
				ctx.strokeStyle = `rgba(79, 227, 165, ${(1 - q) * 0.8})`;
				ctx.lineWidth = 2;
				ctx.beginPath();
				ctx.arc(c.x, c.y, 8 + maxR * q, 0, TAU);
				ctx.stroke();
			}
		};

		const frame = (now: number): void => {
			const dt = Math.min(50, now - last);
			last = now;
			const drift = dt / 1000;
			easeX += (targetX - easeX) * 0.05;
			easeY += (targetY - easeY) * 0.05;

			ctx.clearRect(0, 0, w, h);
			if (nebula) {
				ctx.globalAlpha = 0.82 + 0.18 * Math.sin(now * 0.00025);
				ctx.drawImage(nebula, 0, 0, w, h);
				ctx.globalAlpha = 1;
			}
			for (const star of stars) {
				const cfg = star.cfg;
				star.x += cfg.speed * drift;
				star.y += cfg.speed * 0.35 * drift;
				if (star.x > w + 4) star.x -= w + 8;
				if (star.y > h + 4) star.y -= h + 8;
				const twinkle = 0.72 + 0.28 * Math.sin(now * 0.001 * star.tw + star.phase);
				ctx.globalAlpha = star.a * twinkle;
				ctx.fillStyle = star.color;
				ctx.beginPath();
				ctx.arc(star.x + easeX * cfg.parallax, star.y + easeY * cfg.parallax, star.r, 0, TAU);
				ctx.fill();
			}
			ctx.globalAlpha = 1;
			if (fxKind === "warp") drawWarp(now);
			else if (fxKind === "capture") drawCapture(now);
			if (flybyActive) drawFlyby(now);
			raf = requestAnimationFrame(frame);
		};

		const start = (): void => {
			if (running) return;
			running = true;
			last = performance.now();
			raf = requestAnimationFrame(frame);
		};
		const stop = (): void => {
			if (!running) return;
			running = false;
			cancelAnimationFrame(raf);
		};
		const onVisibility = (): void => {
			if (document.hidden) stop();
			else start();
		};
		document.addEventListener("visibilitychange", onVisibility);
		start();

		return () => {
			stop();
			document.removeEventListener("visibilitychange", onVisibility);
			window.removeEventListener("pointermove", onPointer);
		};
	});
</script>

<canvas class="backdrop" data-backdrop="space" bind:this={canvasEl} aria-hidden="true"></canvas>

<style>
	.backdrop {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		pointer-events: none;
		z-index: 0;
	}
</style>
