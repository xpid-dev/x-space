<script lang="ts">
	import {
		generateStarfield,
		layerOffset,
		seededRng,
		starCountFor,
		type StarfieldLayer,
	} from '$lib/graphics/starfield';
	import { enhancedGraphicsEnabled, graphicsMode } from '$lib/stores/graphics.svelte';

	/** Fixed upper bound keeps the backdrop light on every display size. */
	const MAX_DPR = 1.5;
	const STARS_PER_LAYER = 70;
	const LAYER_COUNT = 3;

	/** True when the Enhanced mode is selected (canvas is mounted). */
	const modeEnhanced = $derived(graphicsMode() === 'enhanced');
	/** True when animation loops may run (Enhanced AND motion allowed). */
	const animate = $derived(enhancedGraphicsEnabled());

	let canvasEl = $state<HTMLCanvasElement | null>(null);

	/** Pre-rendered nebula glows (re-drawn only on resize). */
	let nebulaCanvas: HTMLCanvasElement | null = null;

	interface Backdrop {
		layers: StarfieldLayer[];
		width: number;
		height: number;
	}

	function paintNebula(target: HTMLCanvasElement, width: number, height: number): void {
		const ctx = target.getContext('2d');
		if (!ctx) return;
		target.width = Math.max(1, Math.round(width));
		target.height = Math.max(1, Math.round(height));
		ctx.clearRect(0, 0, target.width, target.height);
		const glows: Array<[number, number, number, string]> = [
			[0.18, 0.12, 0.5, 'oklch(0.35 0.12 265 / 0.55)'],
			[0.85, 0.9, 0.45, 'oklch(0.32 0.12 220 / 0.45)'],
			[0.65, 0.25, 0.3, 'oklch(0.3 0.1 320 / 0.28)'],
		];
		for (const [cx, cy, radius, color] of glows) {
			const r = radius * Math.max(target.width, target.height);
			const gradient = ctx.createRadialGradient(
				cx * target.width,
				cy * target.height,
				0,
				cx * target.width,
				cy * target.height,
				r
			);
			gradient.addColorStop(0, color);
			gradient.addColorStop(1, 'transparent');
			ctx.fillStyle = gradient;
			ctx.fillRect(0, 0, target.width, target.height);
		}
	}

	function buildBackdrop(width: number, height: number): Backdrop {
		const count = starCountFor(width, height, STARS_PER_LAYER);
		return {
			layers: generateStarfield(seededRng(0x5ace), LAYER_COUNT, count),
			width,
			height,
		};
	}

	function renderFrame(ctx: CanvasRenderingContext2D, backdrop: Backdrop, elapsed: number): void {
		const { width, height } = backdrop;
		ctx.clearRect(0, 0, width, height);

		// Nebula glows with a slow, subtle breathing pulse.
		if (nebulaCanvas !== null) {
			const pulse = 0.75 + 0.25 * Math.sin(elapsed * 0.00021);
			ctx.globalAlpha = pulse;
			ctx.drawImage(nebulaCanvas, 0, 0, width, height);
			ctx.globalAlpha = 1;
		}

		// Parallax star layers drifting left at depth-scaled speeds.
		ctx.fillStyle = '#dbe6ff';
		for (const layer of backdrop.layers) {
			const offset = layerOffset(layer, elapsed / 1000);
			for (const star of layer.stars) {
				const x = (((star.x - offset) % 1) + 1) % 1;
				const twinkle = 0.55 + 0.45 * Math.sin(elapsed * 0.0016 + star.twinkle * Math.PI * 2);
				ctx.globalAlpha = twinkle * (0.35 + star.radius * 0.4);
				ctx.beginPath();
				ctx.arc(x * width, star.y * height, star.radius, 0, Math.PI * 2);
				ctx.fill();
			}
		}
		ctx.globalAlpha = 1;
	}

	$effect(() => {
		if (!modeEnhanced) return;
		const canvas = canvasEl;
		if (canvas === null) return;
		const ctx = canvas.getContext('2d');
		if (ctx === null) return;

		let backdrop: Backdrop | null = null;
		let rafId = 0;
		let running = false;
		let last = 0;
		let elapsed = 0;

		const resize = (): void => {
			const dpr = Math.min(MAX_DPR, window.devicePixelRatio || 1);
			const width = window.innerWidth;
			const height = window.innerHeight;
			canvas.width = Math.round(width * dpr);
			canvas.height = Math.round(height * dpr);
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			nebulaCanvas = document.createElement('canvas');
			paintNebula(nebulaCanvas, width * 0.5, height * 0.5);
			backdrop = buildBackdrop(width, height);
			if (!running) {
				// Keep a static (or freshly resized) frame visible.
				elapsed = elapsed || 4000;
				renderFrame(ctx, backdrop, elapsed);
			}
		};

		const frame = (now: number): void => {
			if (!running || backdrop === null) return;
			elapsed += now - last;
			last = now;
			renderFrame(ctx, backdrop, elapsed);
			rafId = requestAnimationFrame(frame);
		};

		const start = (): void => {
			if (running || backdrop === null) return;
			running = true;
			last = performance.now();
			rafId = requestAnimationFrame(frame);
		};

		const stop = (): void => {
			running = false;
			cancelAnimationFrame(rafId);
		};

		const onVisibility = (): void => {
			if (document.hidden) {
				stop();
			} else {
				start();
			}
		};

		resize();
		window.addEventListener('resize', resize);

		if (animate) {
			start();
			document.addEventListener('visibilitychange', onVisibility);
		}
		// Reduced motion (or a paused tab): resize() already painted a single
		// static frame and no animation loop is ever started.

		return () => {
			stop();
			window.removeEventListener('resize', resize);
			document.removeEventListener('visibilitychange', onVisibility);
			nebulaCanvas = null;
		};
	});
</script>

{#if modeEnhanced}
	<canvas
		bind:this={canvasEl}
		class="pointer-events-none fixed inset-0 -z-10"
		aria-hidden="true"
		data-testid="space-backdrop"
		data-animated={animate ? 'true' : 'false'}
	></canvas>
{/if}