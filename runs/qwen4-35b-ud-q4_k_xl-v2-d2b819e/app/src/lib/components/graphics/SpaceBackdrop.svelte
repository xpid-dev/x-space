<script lang="ts">
	import { Starfield } from '$lib/graphics/backdrop';
	import { fx } from '$lib/graphics/fx';

	/**
	 * Animated space backdrop (Milestone 5): a lightweight `<canvas>` layer
	 * behind the whole app rendering a parallax starfield + nebula glow.
	 *
	 * Lifecycle discipline:
	 *  - one rAF loop, registered with the shared `fx.loops` counter so tests
	 *    can prove it is cancelled on unmount / mode toggle;
	 *  - paused on `visibilitychange` (hidden) and resumed on return;
	 *  - DPR capped at 2 and a built-in star-budget guardrail in `Starfield`
	 *    keep it at 60 FPS on modest hardware;
	 *  - every listener and the loop are torn down in the `$effect` cleanup.
	 *
	 * The component only mounts in Enhanced Visuals — `prefers-reduced-motion`
	 * forces Classic HUD upstream, so heavy animation can never run for users
	 * who asked for less motion.
	 */
	let canvasEl = $state<HTMLCanvasElement | null>(null);

	$effect(() => {
		const canvas = canvasEl;
		if (!canvas) return;
		const ctx = canvas.getContext('2d');
		if (!ctx) return;

		const starfield = new Starfield();
		let raf = 0;
		let running = false;
		let disposed = false;
		let last = performance.now();

		const resize = (): void => {
			const width = canvas.clientWidth;
			const height = canvas.clientHeight;
			if (width === 0 || height === 0) return;
			const scale = Math.min(window.devicePixelRatio || 1, 2);
			canvas.width = Math.round(width * scale);
			canvas.height = Math.round(height * scale);
			ctx.setTransform(scale, 0, 0, scale, 0, 0);
			starfield.resize(width, height);
		};

		const frame = (now: number): void => {
			if (!running || disposed) return;
			const dt = Math.min(now - last, 64);
			last = now;
			starfield.noteFrame(dt);
			starfield.update(dt);
			starfield.render(ctx);
			raf = requestAnimationFrame(frame);
		};

		const start = (): void => {
			if (running || disposed) return;
			running = true;
			fx.trackLoop(1);
			last = performance.now();
			raf = requestAnimationFrame(frame);
		};

		const stop = (): void => {
			if (!running) return;
			running = false;
			cancelAnimationFrame(raf);
			fx.trackLoop(-1);
		};

		const onVisibility = (): void => {
			if (document.hidden) stop();
			else {
				resize(); // The backing store may have been dropped while hidden.
				start();
			}
		};

		const onPointer = (event: PointerEvent): void => {
			starfield.setPointer(
				(event.clientX / Math.max(window.innerWidth, 1)) * 2 - 1,
				(event.clientY / Math.max(window.innerHeight, 1)) * 2 - 1,
			);
		};

		const observer = new ResizeObserver(resize);
		observer.observe(canvas);
		resize();
		start();
		document.addEventListener('visibilitychange', onVisibility);
		window.addEventListener('pointermove', onPointer, { passive: true });

		return () => {
			disposed = true;
			stop();
			observer.disconnect();
			document.removeEventListener('visibilitychange', onVisibility);
			window.removeEventListener('pointermove', onPointer);
		};
	});
</script>

<canvas bind:this={canvasEl} class="space-backdrop" data-graphics-canvas aria-hidden="true"></canvas>

<style>
	.space-backdrop {
		position: fixed;
		inset: 0;
		z-index: 0;
		width: 100%;
		height: 100%;
		pointer-events: none;
		animation: backdrop-in 0.8s ease-out both;
	}

	@media (prefers-reduced-motion: reduce) {
		.space-backdrop {
			animation: none;
		}
	}

	@keyframes backdrop-in {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}
</style>