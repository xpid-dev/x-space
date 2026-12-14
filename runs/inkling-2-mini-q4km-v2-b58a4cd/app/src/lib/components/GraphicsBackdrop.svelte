<script lang="ts">
	/**
	 * GraphicsBackdrop — Enhanced Visuals layer.
	 *
	 * A lightweight 2D canvas rendering a slowly drifting, three-layer parallax
	 * starfield with a soft nebula glow, sitting behind the app shell. It is
	 * deliberately performance-bounded:
	 *  - one prerendered low-res nebula blitted per frame (never re-drawn),
	 *  - stars as pre-rendered glow sprites blitted with `drawImage`,
	 *  - DPR capped at 1.5, star count scaled to viewport area,
	 *  - a single rAF loop that pauses on `visibilitychange` and when motion
	 *    is reduced (a single static frame is drawn instead).
	 *
	 * All loops and listeners are cleaned up on unmount or when enhanced mode
	 * is toggled off — the parent conditionally renders this component.
	 */
	import { onMount } from "svelte";
	import { MediaQuery } from "svelte/reactivity";

	const DPR_CAP = 1.5;
	const STAR_AREA = 7600; // px of viewport area per star (upper bound on density)
	const STAR_MAX = 220;
	const DPR_MIN = 1;

	interface Star {
		x: number;
		y: number;
		r: number;
		a: number;
		layer: number;
		speed: number; // px/sec — drift
		phase: number;
		twSpeed: number;
		depth: number; // parallax depth 0..1
	}

	const reduced = new MediaQuery("(prefers-reduced-motion: reduce)");

	let canvas: HTMLCanvasElement | null = $state(null);
	let ctx: CanvasRenderingContext2D | null = null;
	let nebula: HTMLCanvasElement | null = null;
	let sprites: HTMLCanvasElement[] = [];
	let stars: Star[] = [];
	let w = 0;
	let h = 0;
	let rafId = 0;
	let lastTime = 0;
	let running = false;
	let parallaxX = 0.5;
	let parallaxY = 0.5;
	let targetX = 0.5;
	let targetY = 0.5;
	let resizeTimer: ReturnType<typeof setTimeout> | null = null;

	const LAYER_SPEED = [7, 15, 27];
	const LAYER_COLOR = ["#cfe1ff", "#9fd4ff", "#f2f8ff"];
	const LAYER_SIZE = [1.35, 1.9, 2.5];
	const LAYER_DEPTH = [0.22, 0.5, 1];

	function makeSprite(color: string, hue: string): HTMLCanvasElement {
		const size = 48;
		const sprite = document.createElement("canvas");
		sprite.width = size;
		sprite.height = size;
		const c = sprite.getContext("2d");
		if (!c) return sprite;
		const mid = size / 2;
		const grad = c.createRadialGradient(mid, mid, 0, mid, mid, mid);
		grad.addColorStop(0, "#ffffff");
		grad.addColorStop(0.28, color);
		grad.addColorStop(0.55, hue);
		grad.addColorStop(1, "rgba(0,0,0,0)");
		c.fillStyle = grad;
		c.fillRect(0, 0, size, size);
		return sprite;
	}

	function buildSprites(): void {
		sprites = LAYER_COLOR.map((color, i) => makeSprite(color, `rgba(${i === 2 ? "199,210,254" : i === 1 ? "125,211,252" : "147,197,253"},0.9)`));
	}

	function buildNebula(): void {
		// Low-res prerender — the browser smooths it on blit.
		const nw = Math.max(320, Math.round(w / 4));
		const nh = Math.max(180, Math.round(h / 4));
		const neb = document.createElement("canvas");
		neb.width = nw;
		neb.height = nh;
		const c = neb.getContext("2d");
		if (!c) return;

		// Two volumetric-ish blobs + a faint magenta ridge, additive.
		c.globalCompositeOperation = "lighter";
		const blob = (x: number, y: number, r: number, color: string) => {
			const g = c.createRadialGradient(x, y, 0, x, y, r);
			g.addColorStop(0, color);
			g.addColorStop(1, "rgba(0,0,0,0)");
			c.fillStyle = g;
			c.fillRect(0, 0, nw, nh);
		};
		blob(nw * 0.16, nh * 0.08, nw * 0.62, "rgba(139, 92, 246, 0.34)"); // indigo top-left
		blob(nw * 0.92, nh * 0.95, nw * 0.7, "rgba(34, 211, 238, 0.22)"); // cyan bottom-right
		blob(nw * 0.82, nh * 0.1, nw * 0.48, "rgba(56, 189, 248, 0.13)"); // sky top-right
		blob(nw * 0.52, nh * 0.62, nw * 0.42, "rgba(217, 70, 239, 0.10)"); // faint magenta ridge

		// Vignette: darken the corners into the deep space of the background.
		c.globalCompositeOperation = "source-over";
		const v = c.createRadialGradient(nw / 2, nh / 2, Math.min(nw, nh) * 0.32, nw / 2, nh / 2, nw * 0.78);
		v.addColorStop(0, "rgba(4,6,13,0)");
		v.addColorStop(1, "rgba(4,6,13,0.72)");
		c.fillStyle = v;
		c.fillRect(0, 0, nw, nh);

		nebula = neb;
	}

	function buildStars(): void {
		const count = Math.min(STAR_MAX, Math.max(70, Math.round((w * h) / STAR_AREA)));
		const list: Star[] = [];
		for (let i = 0; i < count; i++) {
			// Weighted: 55% far, 30% mid, 15% near.
			const roll = Math.random();
			const layer = roll < 0.55 ? 0 : roll < 0.85 ? 1 : 2;
			const depth = LAYER_DEPTH[layer];
			list.push({
				x: Math.random() * w,
				y: Math.random() * h,
				r: LAYER_SIZE[layer] * (0.8 + Math.random() * 0.55),
				a: 0.35 + Math.random() * 0.6,
				layer,
				speed: LAYER_SPEED[layer] * (0.75 + Math.random() * 0.5),
				phase: Math.random() * Math.PI * 2,
				twSpeed: 0.004 + Math.random() * 0.009,
				depth,
			});
		}
		stars = list;
	}

	function sizeCanvas(): void {
		if (!canvas) return;
		w = window.innerWidth;
		h = window.innerHeight;
		const dpr = Math.min(Math.max(window.devicePixelRatio || 1, DPR_MIN), DPR_CAP);
		canvas.width = Math.round(w * dpr);
		canvas.height = Math.round(h * dpr);
		canvas.style.width = `${w}px`;
		canvas.style.height = `${h}px`;
		ctx = canvas.getContext("2d");
		if (!ctx) return;
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		nebula = null;
		buildNebula();
		buildStars();
	}

	function clampPointer(): void {
		targetX = Math.max(0, Math.min(1, targetX));
		targetY = Math.max(0, Math.min(1, targetY));
	}

	function drawFrame(now: number, dt: number): void {
		if (!ctx || !canvas) return;
		const t = now || 0;
		parallaxX += (targetX - parallaxX) * 0.055;
		parallaxY += (targetY - parallaxY) * 0.055;
		clampPointer();

		ctx.clearRect(0, 0, w, h);
		if (nebula) {
			ctx.drawImage(nebula, 0, 0, w, h);
		}
		for (const star of stars) {
			star.x -= star.speed * dt * 0.001; // px/sec, dt in ms
			if (star.x < -10) {
				star.x = w + 10;
				star.y = Math.random() * h;
			}
			const twinkle = 0.74 + 0.26 * Math.sin(t * star.twSpeed + star.phase);
			const size = star.r * 2 * (0.82 + 0.18 * twinkle);
			ctx.globalAlpha = star.a * twinkle;
			ctx.drawImage(
				sprites[star.layer],
				star.x + (parallaxX - 0.5) * star.depth * 26 - size / 2,
				star.y + (parallaxY - 0.5) * star.depth * 16 - size / 2,
				size,
				size,
			);
		}
		ctx.globalAlpha = 1;
	}

	function loop(now: number): void {
		if (!running) return;
		const dt = Math.min(60, lastTime ? now - lastTime : 16);
		lastTime = now;
		drawFrame(now, dt);
		rafId = requestAnimationFrame(loop);
	}

	function start(): void {
		if (running || reduced.current || document.hidden) {
			renderStatic();
			return;
		}
		if (!ctx) return;
		if (!sprites.length) buildSprites();
		if (!nebula) {
			buildNebula();
			buildStars();
		}
		running = true;
		lastTime = performance.now();
		rafId = requestAnimationFrame(loop);
	}

	function stop(): void {
		running = false;
		if (rafId) cancelAnimationFrame(rafId);
		rafId = 0;
	}

	function renderStatic(): void {
		if (!ctx) return;
		if (!sprites.length) buildSprites();
		ctx.clearRect(0, 0, w, h);
		if (nebula) ctx.drawImage(nebula, 0, 0, w, h);
		for (const star of stars) {
			const size = star.r * 2;
			ctx.globalAlpha = star.a;
			ctx.drawImage(sprites[star.layer], star.x - size / 2, star.y - size / 2, size, size);
		}
		ctx.globalAlpha = 1;
	}

	function handleVisibility(): void {
		if (document.hidden) {
			stop();
		} else {
			start();
		}
	}

	function handlePointer(e: PointerEvent): void {
		targetX = e.clientX / Math.max(1, window.innerWidth);
		targetY = e.clientY / Math.max(1, window.innerHeight);
	}

	function handleResize(): void {
		if (resizeTimer) clearTimeout(resizeTimer);
		resizeTimer = setTimeout(() => {
			sizeCanvas();
			renderStatic();
		}, 120);
	}

	// Motion reduced or hidden: draw a static frame and stop the loop.
	$effect(() => {
		if (reduced.current) {
			stop();
			renderStatic();
		} else {
			start();
		}
		return () => stop();
	});

	onMount(() => {
		if (!sprites.length) buildSprites();
		sizeCanvas();
		window.addEventListener("resize", handleResize);
		document.addEventListener("visibilitychange", handleVisibility);
		window.addEventListener("pointermove", handlePointer, { passive: true });
		// First paint — a single static frame before the loop kicks in.
		renderStatic();
		start();

		return () => {
			window.removeEventListener("resize", handleResize);
			document.removeEventListener("visibilitychange", handleVisibility);
			window.removeEventListener("pointermove", handlePointer);
			if (resizeTimer) clearTimeout(resizeTimer);
			stop();
			nebula = null;
			sprites = [];
			stars = [];
			ctx = null;
		};
	});
</script>

<canvas
	bind:this={canvas}
	class="graphics-backdrop"
	aria-hidden="true"
	tabindex="-1"
	data-testid="graphics-backdrop"
></canvas>

<style>
	.graphics-backdrop {
		position: fixed;
		inset: 0;
		z-index: 0;
		pointer-events: none;
		animation: backdrop-in 650ms ease-out both;
	}
	@keyframes backdrop-in {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.graphics-backdrop {
			animation: none;
		}
	}
</style>
