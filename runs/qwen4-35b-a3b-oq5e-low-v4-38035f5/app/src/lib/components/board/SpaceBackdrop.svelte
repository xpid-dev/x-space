<script lang="ts">
	/**
	 * M5 animated space backdrop — lightweight 2D-canvas parallax starfield with a
	 * subtle nebula glow and orbital rings (docs/6-milestone-graphics.md §2). Mounted
	 * only in Enhanced Visuals; pointer-transparent and aria-hidden so tiles stay
	 * hit-testable. Pure star math lives in $lib/motion/starfield.ts; this component
	 * owns the rAF loop, DPR scaling, and teardown.
	 *
	 * Performance contract (60 FPS on CPU rasterizers too): the nebula glow and
	 * orbital rings are pre-rendered once per resize into an offscreen layer, so each
	 * frame costs one void fill, one layer blit, and batched star paths — never
	 * per-frame full-screen gradient construction.
	 *
	 * Lifecycle contract: the $effect cleanup cancels the rAF loop, removes the
	 * visibilitychange listener, and disconnects the resize observer — toggling the
	 * graphics mode off (or New Game/unmount) leaks zero frames or listeners. When
	 * the tab is hidden the loop stops scheduling and resumes cleanly on return.
	 */
	import {
		NEBULAE,
		advanceStarfield,
		createStarfield,
		twinkleAlpha,
	} from '$lib/motion/starfield';

	/** Fixed seed — the backdrop is ambient art, deterministic across sessions. */
	const BACKDROP_SEED = 0x5eed57;
	const MAX_DPR = 2;
	const ORBIT_RINGS: readonly { cx: number; cy: number; rx: number; ry: number }[] = [
		{ cx: 0.5, cy: 0.52, rx: 0.46, ry: 0.3 },
		{ cx: 0.5, cy: 0.52, rx: 0.62, ry: 0.42 },
		{ cx: 0.5, cy: 0.52, rx: 0.8, ry: 0.56 },
	];

	let canvas = $state<HTMLCanvasElement | null>(null);

	$effect(() => {
		const node = canvas;
		if (!node) {
			return;
		}
		const ctx = node.getContext('2d');
		if (!ctx) {
			return;
		}

		const field = createStarfield(BACKDROP_SEED);
		let width = 0;
		let height = 0;
		let rafId = 0;
		let last = performance.now();
		let elapsed = 0;
		let running = false;

		/** Offscreen layer: nebula gradients + orbital rings, painted once per resize. */
		const glowLayer = document.createElement('canvas');
		const glowCtx = glowLayer.getContext('2d');

		const paintGlowLayer = (dpr: number): void => {
			if (!glowCtx) {
				return;
			}
			glowLayer.width = Math.max(1, Math.round(width * dpr));
			glowLayer.height = Math.max(1, Math.round(height * dpr));
			glowCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
			const minDim = Math.min(width, height);
			for (const nebula of NEBULAE) {
				const radius = nebula.radius * minDim;
				const gradient = glowCtx.createRadialGradient(
					nebula.x * width,
					nebula.y * height,
					0,
					nebula.x * width,
					nebula.y * height,
					radius,
				);
				gradient.addColorStop(0, `rgba(${nebula.color}, ${nebula.alpha})`);
				gradient.addColorStop(1, `rgba(${nebula.color}, 0)`);
				glowCtx.fillStyle = gradient;
				glowCtx.fillRect(0, 0, width, height);
			}
			glowCtx.strokeStyle = 'rgba(75, 225, 255, 0.028)';
			glowCtx.lineWidth = 1;
			for (const ring of ORBIT_RINGS) {
				glowCtx.beginPath();
				glowCtx.ellipse(
					ring.cx * width,
					ring.cy * height,
					ring.rx * minDim,
					ring.ry * minDim,
					0,
					0,
				Math.PI * 2,
				);
				glowCtx.stroke();
			}
		};

		const resize = (): void => {
			const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
			width = node.clientWidth;
			height = node.clientHeight;
			node.width = Math.max(1, Math.round(width * dpr));
			node.height = Math.max(1, Math.round(height * dpr));
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			paintGlowLayer(dpr);
		};

		const draw = (): void => {
			// Deep void ground + pre-rendered nebula/ring layer (slow pulse via alpha)
			// + batched parallax stars. No per-frame gradient construction.
			ctx.fillStyle = '#060a13';
			ctx.fillRect(0, 0, width, height);
			if (glowLayer.width > 0) {
				ctx.globalAlpha = 0.85 + 0.15 * Math.sin(elapsed * 0.3);
				ctx.drawImage(glowLayer, 0, 0, width, height);
				ctx.globalAlpha = 1;
			}
			ctx.fillStyle = '#e9eefb';
			for (const layer of field.layers) {
				for (const star of layer.stars) {
					ctx.globalAlpha = twinkleAlpha(star, elapsed);
					ctx.fillRect(
						star.x * width - star.radius,
						star.y * height - star.radius,
						star.radius * 2,
						star.radius * 2,
					);
				}
			}
			ctx.globalAlpha = 1;
		};

		const frame = (now: number): void => {
			const dt = Math.min((now - last) / 1000, 0.1);
			last = now;
			elapsed += dt;
			advanceStarfield(field, dt);
			draw();
			rafId = requestAnimationFrame(frame);
		};

		const start = (): void => {
			if (running || document.hidden) {
				return;
			}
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
		draw();
		start();

		const observer = new ResizeObserver(resize);
		observer.observe(node);
		document.addEventListener('visibilitychange', onVisibility);

		return () => {
			stop();
			observer.disconnect();
			document.removeEventListener('visibilitychange', onVisibility);
		};
	});
</script>

<canvas
	bind:this={canvas}
	class="backdrop"
	aria-hidden="true"
	data-testid="space-backdrop"
></canvas>

<style>
	.backdrop {
		position: absolute;
		inset: 0;
		z-index: 0;
		width: 100%;
		height: 100%;
		pointer-events: none;
	}
</style>