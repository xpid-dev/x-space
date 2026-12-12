<script lang="ts">
	import { onMount } from 'svelte';

	/**
	 * Lightweight parallax starfield backdrop.
	 *
	 * - Three parallax layers (far → near) with gentle drift, twinkle and
	 *   pointer parallax.
	 * - A pre-rendered nebula gradient painted beneath the stars.
	 * - Pauses when the tab is hidden (`visibilitychange`) and cancels every
	 *   `requestAnimationFrame` loop and listener on unmount or mode toggle.
	 * - Under `prefers-reduced-motion` it paints one static frame instead of
	 *   an animation loop.
	 */

	interface Star {
		/** 0..1 fraction of canvas (x). Drift: pixels per second. */
		x: number;
		y: number;
		layer: 0 | 1 | 2;
		size: number;
		baseAlpha: number;
		twinkleSpeed: number;
		twinklePhase: number;
		drift: number;
	}

	let { active = true }: { active?: boolean } = $props();

	let canvas = $state<HTMLCanvasElement | undefined>(undefined);
	let reducedMotion = $state(false);

	const LAYER_DRIFT = [4, 9, 17] as const; // px/s, far → near
	const LAYER_PARALLAX = [4, 11, 22] as const; // px of pointer lean
	const LAYER_STARS = [90, 55, 28] as const;
	const LAYER_SIZE: [number, number][] = [
		[0.5, 1.1],
		[0.9, 1.7],
		[1.5, 2.5],
	];
	const STAR_CAP = 180;

	/* Deterministic pseudo-random so the sky is stable across reloads. */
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

	function makeStars(): Star[] {
		const rand = mulberry32(0x5eed1a);
		const stars: Star[] = [];
		LAYER_STARS.forEach((count, layer) => {
			const [minSize, maxSize] = LAYER_SIZE[layer];
			for (let i = 0; i < count; i++) {
				stars.push({
					x: rand(),
					y: rand(),
					layer: layer as 0 | 1 | 2,
					size: minSize + rand() * (maxSize - minSize),
					baseAlpha: 0.45 + rand() * 0.55,
					twinkleSpeed: 0.6 + rand() * 1.6,
					twinklePhase: rand() * Math.PI * 2,
					drift: LAYER_DRIFT[layer] * (0.7 + rand() * 0.6),
				});
			}
		});
		return stars.slice(0, STAR_CAP);
	}

	onMount(() => {
		try {
			reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		} catch {
			reducedMotion = false;
		}
		const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
		const onChange = () => {
			reducedMotion = mq.matches;
		};
		mq.addEventListener('change', onChange);
		return () => mq.removeEventListener('change', onChange);
	});

	$effect(() => {
		if (!active || !canvas || !canvas.isConnected) return;

		// Read reactive deps (makes the effect re-run on toggle/motion change).
		const reduceMotion = reducedMotion;

		const el = canvas;
		const context = el.getContext('2d');
		if (!context) return;
		// Const binding captured by every nested closure, already narrowed.
		const ctx: CanvasRenderingContext2D = context;

		let raf = 0;
		let running = false;
		let nebula: HTMLCanvasElement | null = null;
		let cssW = 0;
		let cssH = 0;

		const stars = makeStars();
		const pointer = { x: 0, y: 0 };
		const smooth = { x: 0, y: 0 };

		function renderNebula(): void {
			const off = document.createElement('canvas');
			off.width = Math.max(2, Math.round(cssW));
			off.height = Math.max(2, Math.round(cssH));
			const octx = off.getContext('2d');
			if (!octx) return;
			const blobs = [
				{ x: 0.22, y: 0.3, r: 0.55, color: '76, 56, 198' },
				{ x: 0.78, y: 0.22, r: 0.5, color: '14, 116, 144' },
				{ x: 0.55, y: 0.82, r: 0.6, color: '126, 34, 156' },
			];
			for (const b of blobs) {
				const cx = b.x * cssW;
				const cy = b.y * cssH;
				const radius = b.r * Math.max(cssW, cssH);
				const g = octx.createRadialGradient(cx, cy, 0, cx, cy, radius);
				g.addColorStop(0, `rgba(${b.color}, 0.34)`);
				g.addColorStop(0.45, `rgba(${b.color}, 0.14)`);
				g.addColorStop(1, `rgba(${b.color}, 0)`);
				octx.fillStyle = g;
				octx.fillRect(0, 0, cssW, cssH);
			}
			nebula = off;
		}

		function resize(): void {
			const rect = el.getBoundingClientRect();
			cssW = Math.max(1, rect.width);
			cssH = Math.max(1, rect.height);
			const dpr = Math.min(window.devicePixelRatio || 1, 2);
			el.width = Math.round(cssW * dpr);
			el.height = Math.round(cssH * dpr);
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			nebula = null; // force a fresh nebula pass
			if (reduceMotion) draw(0);
		}

		function draw(tMs: number): void {
			const t = tMs / 1000;
			const w = cssW;
			const h = cssH;
			ctx.clearRect(0, 0, w, h);

			if (!nebula) renderNebula();
			if (nebula) {
				const pulse = reduceMotion ? 0.9 : 0.86 + 0.14 * Math.sin(t * 0.4);
				const driftX = reduceMotion ? 0 : Math.sin(t * 0.07) * 6;
				const driftY = reduceMotion ? 0 : Math.cos(t * 0.05) * 6;
				ctx.save();
				ctx.globalAlpha = 0.62 * pulse;
				ctx.globalCompositeOperation = 'lighter';
				ctx.drawImage(nebula, driftX, driftY, w, h);
				ctx.restore();
			}

			smooth.x += (pointer.x - smooth.x) * 0.045;
			smooth.y += (pointer.y - smooth.y) * 0.045;

			for (const star of stars) {
				const depth = LAYER_PARALLAX[star.layer];
				const driftPx = reduceMotion ? 0 : -t * star.drift;
				const px = ((((star.x * w + driftPx) % w) + w) % w) + smooth.x * depth;
				const py =
					((((star.y * h + (reduceMotion ? 0 : t * star.drift * 0.35)) % h) + h) % h) +
					smooth.y * depth * 0.7;
				const tw = reduceMotion
					? 0.92
					: 0.72 + 0.28 * Math.sin(t * star.twinkleSpeed + star.twinklePhase);
				ctx.globalAlpha = star.baseAlpha * tw;
				ctx.fillStyle = star.layer === 2 ? '#e0f2fe' : '#cfe3ff';
				ctx.beginPath();
				ctx.arc(px, py, star.size, 0, Math.PI * 2);
				ctx.fill();
			}
			ctx.globalAlpha = 1;
		}

		function loop(tMs: number): void {
			if (!running) return;
			draw(tMs);
			raf = requestAnimationFrame(loop);
		}

		function start(): void {
			if (running || document.hidden || reduceMotion) return;
			running = true;
			raf = requestAnimationFrame(loop);
		}

		function stop(): void {
			running = false;
			cancelAnimationFrame(raf);
		}

		function onPointerMove(e: PointerEvent): void {
			if (reduceMotion) return;
			const vw = window.innerWidth || 1;
			const vh = window.innerHeight || 1;
			pointer.x = (e.clientX / vw - 0.5) * 2;
			pointer.y = (e.clientY / vh - 0.5) * 2;
		}

		function onVisibility(): void {
			if (document.hidden) stop();
			else start();
		}

		resize();
		if (reduceMotion) {
			draw(0);
		} else {
			start();
		}

		window.addEventListener('resize', resize);
		window.addEventListener('pointermove', onPointerMove, { passive: true });
		document.addEventListener('visibilitychange', onVisibility);

		return () => {
			running = false;
			cancelAnimationFrame(raf);
			window.removeEventListener('resize', resize);
			window.removeEventListener('pointermove', onPointerMove);
			document.removeEventListener('visibilitychange', onVisibility);
		};
	});
</script>

<canvas
	bind:this={canvas}
	class="fixed inset-0 -z-10 h-full w-full"
	data-testid="space-backdrop"
	aria-hidden="true"
></canvas>
