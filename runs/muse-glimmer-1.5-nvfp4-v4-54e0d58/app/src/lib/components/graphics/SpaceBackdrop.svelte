<script lang="ts">
	import { cappedDpr, createNebulae, createStars, drawStarfield, starBudget, stepStars } from '$lib/graphics/starfield';

	interface Props {
		seed?: number;
		hardwareConcurrency?: number;
	}

	let { seed = 1337, hardwareConcurrency = 4 }: Props = $props();
	let canvasEl: HTMLCanvasElement | undefined = $state();

	// Exactly one rAF loop, owned by this effect. Cleanup cancels the
	// frame, disconnects the ResizeObserver and removes the visibility
	// listener — unmount or a mode toggle (conditional mount) therefore
	// can never leak a loop. Hidden tabs pause instead of burning frames.
	$effect(() => {
		const canvas = canvasEl;
		if (!canvas) return;
		const ctx = canvas.getContext('2d');
		if (!ctx) return;
		let stars = createStars(seed, 170, 1, 1);
		const nebulae = createNebulae(seed);
		let raf = 0;
		let running = false;
		let lastTime = 0;
		let elapsed = 0;
		let width = 0;
		let height = 0;

		const resize = () => {
			const rect = canvas.getBoundingClientRect();
			width = Math.max(1, Math.round(rect.width));
			height = Math.max(1, Math.round(rect.height));
			const dpr = cappedDpr(window.devicePixelRatio ?? 1);
			canvas.width = Math.round(width * dpr);
			canvas.height = Math.round(height * dpr);
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			stars = createStars(seed, starBudget(hardwareConcurrency, width, height), width, height);
			drawStarfield(ctx, width, height, stars, nebulae, elapsed);
		};

		const frame = (time: number) => {
			if (!running) return;
			const dt = lastTime === 0 ? 0.016 : Math.min(0.1, (time - lastTime) / 1000);
			lastTime = time;
			elapsed += dt;
			stars = stepStars(stars, dt);
			drawStarfield(ctx, width, height, stars, nebulae, elapsed);
			raf = requestAnimationFrame(frame);
		};

		const start = () => {
			if (running || document.hidden) return;
			running = true;
			lastTime = 0;
			raf = requestAnimationFrame(frame);
		};
		const stop = () => {
			running = false;
			cancelAnimationFrame(raf);
		};
		const onVisibility = () => {
			if (document.hidden) stop();
			else start();
		};

		resize();
		const ro = new ResizeObserver(resize);
		ro.observe(canvas);
		document.addEventListener('visibilitychange', onVisibility);
		start();
		return () => {
			stop();
			ro.disconnect();
			document.removeEventListener('visibilitychange', onVisibility);
		};
	});
</script>

<canvas
	bind:this={canvasEl}
	class="pointer-events-none absolute inset-0 z-0 h-full w-full"
	aria-hidden="true"
	data-testid="space-backdrop"
></canvas>
