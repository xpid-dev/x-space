<script lang="ts">
	/**
	 * Enhanced space backdrop — parallax starfield + nebula glow.
	 *
	 * A lightweight 2D canvas layered behind the board tiles. It owns:
	 *   - a DPR-capped, area-scaled star field (deterministic seed),
	 *   - a pre-rendered nebula blit with a slow parallax drift,
	 *   - the StarfieldLoop rAF lifecycle (pause on tab hide, full teardown).
	 *
	 * Reduced motion: paints one static frame and never starts the loop.
	 * Mounted only in Enhanced Visuals — the parent gates on it, and the loop
	 * is cancelled on unmount/toggle-off by the $effect cleanup.
	 */

	import { browserHarness, StarfieldLoop } from "$lib/graphics/star-loop";
	import {
		clampDpr,
		driftPx,
		generateStars,
		twinkleAlpha,
		STAR_TINTS,
	} from "$lib/graphics/starfield";

	const STARFIELD_SEED = 202517;

	let canvas = $state<HTMLCanvasElement | null>(null);

	$effect(() => {
		const el = canvas;
		if (!el) return;
		return startStarfield(el);
	});

	function startStarfield(el: HTMLCanvasElement): () => void {
		const ctx = el.getContext("2d");
		if (!ctx) return () => {};

		const reduced =
			typeof window.matchMedia === "function" &&
			window.matchMedia("(prefers-reduced-motion: reduce)").matches;

		let view: {
			cssWidth: number;
			cssHeight: number;
			dpr: number;
			stars: ReturnType<typeof generateStars>;
			nebula: HTMLCanvasElement;
			spriteByTint: Map<string, HTMLCanvasElement>;
		} | null = null;

		function repaint() {
			const width = el.clientWidth;
			const height = el.clientHeight;
			if (width <= 0 || height <= 0) return;

			const dpr = clampDpr(window.devicePixelRatio || 1);
			el.width = Math.round(width * dpr);
			el.height = Math.round(height * dpr);
			el.style.width = `${width}px`;
			el.style.height = `${height}px`;

			const stars = generateStars(STARFIELD_SEED, width, height);
			const nebula = renderNebula(width, height, dpr);
			const spriteByTint = new Map<string, HTMLCanvasElement>();
			for (const tint of STAR_TINTS) {
				spriteByTint.set(tint, makeGlowSprite(tint));
			}
			view = { cssWidth: width, cssHeight: height, dpr, stars, nebula, spriteByTint };
		}

		function paint(time: number) {
			if (!view || !el.isConnected) return;
			const { cssWidth, cssHeight, dpr, stars, nebula, spriteByTint } = view;
			const c = el.getContext("2d");
			if (!c) return;

			c.setTransform(dpr, 0, 0, dpr, 0, 0);
			c.clearRect(0, 0, cssWidth, cssHeight);

			// Nebula blit with a slow parallax drift.
			const driftY = Math.sin(time * 0.00012) * heightDriftPx(cssHeight);
			const driftX = Math.cos(time * 0.00009) * driftPxX(cssWidth);
			c.globalAlpha = 0.82;
			c.drawImage(nebula, driftX, driftY, cssWidth, cssHeight);
			c.globalAlpha = 1;

			// Stars — near ones painted with a hot core.
			for (const star of stars) {
				const x = driftPx(star, time, cssWidth);
				const y = star.y * cssHeight;
				const r = star.size * 2.6;
				const sprite = spriteByTint.get(star.tint);
				if (!sprite) continue;
				c.globalAlpha = twinkleAlpha(star, time);
				c.drawImage(sprite, x - r, y - r, r * 2, r * 2);
				if (star.z > 0.55) {
					c.globalAlpha = Math.min(1, twinkleAlpha(star, time) + 0.25);
					c.fillStyle = "#f8fcff";
					c.beginPath();
					c.arc(x, y, 0.8 + star.z * 0.8, 0, Math.PI * 2);
					c.fill();
				}
			}
			c.globalAlpha = 1;
		}

		function heightDriftPx(height: number): number {
			return Math.max(4, height * 0.02);
		}

		function driftPxX(width: number): number {
			return Math.max(4, width * 0.015);
		}

		function repaintAndPaint() {
			repaint();
			if (reduced) paint(0); // static, no loop
		}

		repaintAndPaint();

		// Observe the board so the field adapts to resizes — regenerating (never
		// appending) the star set, per the memory-leak discipline.
		let observer: ResizeObserver | null = null;
		if (typeof ResizeObserver === "function") {
			observer = new ResizeObserver(() => {
				repaint();
				if (reduced) paint(0);
			});
			observer.observe(el);
		}

		const loop = new StarfieldLoop(browserHarness());
		if (!reduced) {
			// Wait one frame so the canvas lays out before the loop starts.
			loop.start(paint);
		}

		return () => {
			observer?.disconnect();
			loop.destroy();
			el.width = 0;
			el.height = 0;
		};
	}

	/** Pre-render the nebula once per resize — 3-4 soft radial gradients. */
	function renderNebula(width: number, height: number, dpr: number): HTMLCanvasElement {
		const off = document.createElement("canvas");
		off.width = Math.round(width * dpr);
		off.height = Math.round(height * dpr);
		const c = off.getContext("2d");
		if (!c) return off;
		c.setTransform(dpr, 0, 0, dpr, 0, 0);

		const blobs: Array<{ x: number; y: number; r: number; rgb: [number, number, number]; alpha: number }> = [
			{ x: width * 0.2, y: height * 0.24, r: Math.max(width, height) * 0.42, rgb: [88, 128, 245], alpha: 0.3 },
			{ x: width * 0.78, y: height * 0.66, r: Math.max(width, height) * 0.38, rgb: [168, 85, 247], alpha: 0.26 },
			{ x: width * 0.52, y: height * 0.9, r: Math.max(width, height) * 0.3, rgb: [45, 212, 191], alpha: 0.18 },
		];

		for (const blob of blobs) {
			const gradient = c.createRadialGradient(blob.x, blob.y, 0, blob.x, blob.y, blob.r);
			const [r, g, b] = blob.rgb;
			gradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${blob.alpha})`);
			gradient.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, ${blob.alpha * 0.4})`);
			gradient.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
			c.fillStyle = gradient;
			c.fillRect(0, 0, width, height);
		}
		return off;
	}

	/** Pre-render a glow sprite per tint — blitted per star (cheap compositing). */
	function makeGlowSprite(tint: string): HTMLCanvasElement {
		const size = 32;
		const off = document.createElement("canvas");
		off.width = size;
		off.height = size;
		const c = off.getContext("2d");
		if (!c) return off;
		const match = tint.match(/rgba\((\d+), (\d+), (\d+),/);
		if (!match) return off;
		const [r, g, b] = [Number(match[1]), Number(match[2]), Number(match[3])];
		const gradient = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
		gradient.addColorStop(0, `rgba(255, 255, 255, 0.95)`);
		gradient.addColorStop(0.28, `rgba(${r}, ${g}, ${b}, 0.85)`);
		gradient.addColorStop(0.62, `rgba(${r}, ${g}, ${b}, 0.22)`);
		gradient.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
		c.fillStyle = gradient;
		c.fillRect(0, 0, size, size);
		return off;
	}
</script>

<canvas bind:this={canvas} class="starfield-canvas" data-testid="starfield" aria-hidden="true"></canvas>
