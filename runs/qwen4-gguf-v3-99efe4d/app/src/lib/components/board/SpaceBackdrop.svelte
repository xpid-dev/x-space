<script lang="ts">
	import { noteRafEnd, noteRafStart } from "./animation-stats";

	/**
	 * Enhanced-mode space backdrop (M5): one `<canvas>` painting a three-layer
	 * parallax starfield over pre-rendered nebula glows, sitting BEHIND the
	 * board (negative z-index inside an isolated stacking context) so it shows
	 * through the center void and tile gaps without ever washing out legibility.
	 *
	 * Performance contract: the nebulae render once per resize to an offscreen
	 * canvas (drawImage per frame is nearly free), stars are plain fillRects —
	 * ~120 sprites at 60 FPS on integrated graphics. The single rAF loop pauses
	 * on `visibilitychange` and every start is mirrored by a cancel in the
	 * $effect teardown, so mode toggles and unmounts leak nothing (the test
	 * seam asserts rafStarts === rafCancels).
	 */

	let canvasEl = $state<HTMLCanvasElement | null>(null);

	interface Star {
		x: number;
		y: number;
		size: number;
		/** Per-star twinkle rate (Hz-ish) and phase offset. */
		twinkle: number;
		phase: number;
		tint: string;
	}

	interface Layer {
		stars: Star[];
		/** Drift velocity in px/s (parallax: far layers crawl, near layers glide). */
		driftX: number;
		driftY: number;
	}

	// Subtle star tints: ice blue, warm white, faint violet — nothing saturated
	// enough to compete with the tile color bars.
	const TINTS = [
		"oklch(0.97 0.01 230 / 0.95)",
		"oklch(0.93 0.02 210 / 0.8)",
		"oklch(0.95 0.03 280 / 0.7)",
		"oklch(0.9 0.04 190 / 0.65)",
	];

	// Layer blueprints: [star count, drift px/s x, drift px/s y, size range].
	const LAYER_SPECS: ReadonlyArray<readonly [number, number, number, number, number]> = [
		[84, 2.2, 0.8, 0.8, 1.4], // far — dust
		[42, 5.5, 2.0, 1.1, 1.9], // mid — field
		[16, 10.5, 3.6, 1.6, 2.6], // near — bright drifters
	];

	let layers: Layer[] = [];
	let nebula: HTMLCanvasElement | null = null;
	let width = 0;
	let height = 0;
	let dpr = 1;
	let rafId = 0;
	let running = false;
	let lastTime = 0;
	let elapsed = 0;

	function rand(min: number, max: number): number {
		return min + Math.random() * (max - min);
	}

	function buildLayers(w: number, h: number): void {
		// Density scales with area but stays capped — phones get fewer stars,
		// not a denser sky.
		const density = Math.min(1, (w * h) / (1440 * 900));
		layers = LAYER_SPECS.map(([count, dx, dy, sizeMin, sizeMax]) => ({
			driftX: dx,
			driftY: dy,
			stars: Array.from({ length: Math.max(6, Math.round(count * density)) }, () => ({
				x: rand(0, w),
				y: rand(0, h),
				size: rand(sizeMin, sizeMax),
				twinkle: rand(0.4, 1.6),
				phase: rand(0, Math.PI * 2),
				tint: TINTS[Math.floor(Math.random() * TINTS.length)] as string,
			})),
		}));
	}

	/** Pre-renders the nebula glows once per resize (three soft radial blooms). */
	function renderNebula(w: number, h: number): void {
		const off = document.createElement("canvas");
		off.width = Math.max(1, Math.round(w * dpr));
		off.height = Math.max(1, Math.round(h * dpr));
		const ctx = off.getContext("2d");
		if (!ctx) {
			nebula = null;
			return;
		}
		ctx.scale(dpr, dpr);
		const blooms: ReadonlyArray<readonly [number, number, number, string, string]> = [
			[0.82, 0.12, 0.55, "oklch(0.32 0.1 265 / 0.16)", "oklch(0.24 0.08 265 / 0)"],
			[0.12, 0.9, 0.48, "oklch(0.3 0.11 200 / 0.13)", "oklch(0.22 0.08 200 / 0)"],
			[0.95, 0.85, 0.4, "oklch(0.28 0.12 320 / 0.11)", "oklch(0.2 0.09 320 / 0)"],
		];
		for (const [cx, cy, radius, inner, outer] of blooms) {
			const gradient = ctx.createRadialGradient(
				cx * w,
				cy * h,
				0,
				cx * w,
				cy * h,
				radius * Math.max(w, h),
			);
			gradient.addColorStop(0, inner);
			gradient.addColorStop(1, outer);
			ctx.fillStyle = gradient;
			ctx.fillRect(0, 0, w, h);
		}
		nebula = off;
	}

	function frame(now: number): void {
		if (!running) return;
		const ctx = canvasEl?.getContext("2d");
		if (!ctx) {
			stop();
			return;
		}
		const dt = Math.min(0.05, (now - lastTime) / 1000);
		lastTime = now;
		elapsed += dt;

		ctx.clearRect(0, 0, width, height);

		// Nebulae breathe almost imperceptibly (±7px over ~2 minutes).
		if (nebula !== null) {
			const ox = Math.sin(elapsed * 0.05) * 7;
			const oy = Math.cos(elapsed * 0.041) * 6;
			ctx.drawImage(nebula, ox, oy, width, height);
		}

		for (const layer of layers) {
			for (const star of layer.stars) {
				star.x -= layer.driftX * dt;
				star.y -= layer.driftY * dt;
				if (star.x < -4) star.x += width + 8;
				if (star.y < -4) star.y += height + 8;
				const alpha = 0.55 + 0.45 * Math.sin(elapsed * star.twinkle * 2 + star.phase);
				ctx.globalAlpha = Math.max(0.15, alpha);
				ctx.fillStyle = star.tint;
				ctx.fillRect(star.x, star.y, star.size, star.size);
			}
		}
		ctx.globalAlpha = 1;
		rafId = requestAnimationFrame(frame);
	}

	function start(): void {
		if (running || canvasEl === null) return;
		// Defensive: the store already forces Classic under reduced motion, so
		// this component should never even mount then — but a heavy loop must
		// never run under RM even if that invariant is ever broken.
		if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
		running = true;
		noteRafStart();
		lastTime = performance.now();
		rafId = requestAnimationFrame(frame);
	}

	function stop(): void {
		if (!running) return;
		running = false;
		noteRafEnd();
		cancelAnimationFrame(rafId);
	}

	// One effect owns the whole lifecycle: sizing, the rAF loop, the
	// visibilitychange pause, and the teardown that cancels EVERYTHING.
	$effect(() => {
		const canvas = canvasEl;
		if (!canvas) return;
		const host = canvas.parentElement;

		const resize = (): void => {
			const rect = (host ?? canvas).getBoundingClientRect();
			width = Math.max(1, rect.width);
			height = Math.max(1, rect.height);
			dpr = Math.min(2, window.devicePixelRatio || 1);
			canvas.width = Math.round(width * dpr);
			canvas.height = Math.round(height * dpr);
			const ctx = canvas.getContext("2d");
			ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
			buildLayers(width, height);
			renderNebula(width, height);
		};
		resize();

		const observer = new ResizeObserver(resize);
		if (host) observer.observe(host);

		const onVisibility = (): void => {
			if (document.hidden) stop();
			else start();
		};
		document.addEventListener("visibilitychange", onVisibility);
		start();

		return () => {
			stop();
			observer.disconnect();
			document.removeEventListener("visibilitychange", onVisibility);
			layers = [];
			nebula = null;
		};
	});
</script>

<canvas
	bind:this={canvasEl}
	class="space-backdrop"
	data-testid="space-backdrop"
	aria-hidden="true"
></canvas>