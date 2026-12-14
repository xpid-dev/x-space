<script lang="ts">
	import { fx } from '$lib/graphics/fx';

	/**
	 * Board effects overlay (Milestone 5): a transparent `<canvas>` stacked
	 * over the board chassis that renders the transient `fx` layer — ship
	 * flight trails, wormhole warp bursts, the Black Hole pull/vortex and
	 * Earth grant bursts. `Board.svelte` feeds the engine; this component
	 * only owns the clock, the resize/DPR plumbing and the teardown.
	 *
	 * The `data-fx` attribute mirrors `fx.activeKinds()` (only when the set
	 * changes) so E2E can observe effects firing without peeking at pixels.
	 *
	 * Mounts only in Enhanced Visuals; the `$effect` cleanup cancels the rAF
	 * loop, drops every listener/observer and clears all effects, so toggling
	 * the mode off (or starting a new game) leaves zero runaway loops.
	 */
	let canvasEl = $state<HTMLCanvasElement | null>(null);
	let fxKinds = $state('');

	$effect(() => {
		const canvas = canvasEl;
		if (!canvas) return;
		const ctx = canvas.getContext('2d');
		if (!ctx) return;

		let raf = 0;
		let running = false;
		let disposed = false;
		let last = performance.now();
		let lastKinds = '';

		const resize = (): void => {
			const width = canvas.clientWidth;
			const height = canvas.clientHeight;
			if (width === 0 || height === 0) return;
			const scale = Math.min(window.devicePixelRatio || 1, 2);
			canvas.width = Math.round(width * scale);
			canvas.height = Math.round(height * scale);
			ctx.setTransform(scale, 0, 0, scale, 0, 0);
		};

		const frame = (now: number): void => {
			if (!running || disposed) return;
			last = now;
			fx.tick(now);
			fx.render(ctx, canvas.clientWidth, canvas.clientHeight);

			// Mirror active kinds into the DOM only when the set actually changes.
			const kinds = fx.activeKinds().join(',');
			if (kinds !== lastKinds) {
				lastKinds = kinds;
				fxKinds = kinds;
			}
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
				resize();
				start();
			}
		};

		const observer = new ResizeObserver(resize);
		observer.observe(canvas);
		resize();
		start();
		document.addEventListener('visibilitychange', onVisibility);

		return () => {
			disposed = true;
			stop();
			observer.disconnect();
			document.removeEventListener('visibilitychange', onVisibility);
			fx.clear();
			fxKinds = '';
		};
	});
</script>

<canvas
	bind:this={canvasEl}
	class="board-fx"
	data-board-fx
	data-fx={fxKinds === '' ? null : fxKinds}
	aria-hidden="true"
></canvas>

<style>
	.board-fx {
		position: absolute;
		inset: 0;
		z-index: 6;
		width: 100%;
		height: 100%;
		pointer-events: none;
	}
</style>