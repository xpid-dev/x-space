<script lang="ts">
	/**
	 * Parallax starfield + nebula glow behind the board (Enhanced Visuals only).
	 *
	 * Lifecycle discipline (docs/6-milestone-graphics.md §2/§4):
	 * - The whole loop lives inside ONE `$effect` keyed on the graphics store,
	 *   so toggling to Classic HUD unmounts this component — cancelling the rAF
	 *   loop, the resize handler and the visibilitychange listener for good.
	 * - `visibilitychange` PAUSES the loop while the tab is hidden (the loop
	 *   unregisters itself from the leak counter while paused and re-registers
	 *   on return, so `activeLoops()` never lies).
	 * - Under `prefers-reduced-motion` the backdrop renders a single static
	 *   frame (never an animation loop); a low-power device keeps the loop but
	 *   with a sparser, gentler sky.
	 */
	import { createStarfield } from '$lib/effects/starfield';
	import { graphics } from '$lib/stores/graphics.svelte';

	let canvas = $state<HTMLCanvasElement | null>(null);

	$effect(() => {
		const node = canvas;
		if (node === null) return;
		// Tracked reads: flipping the Graphics Mode (or the OS motion
		// preference) re-runs this effect — tearing down the old loop first.
		if (graphics.mode !== 'enhanced') return;
		const scene = createStarfield(node, {
			dprCap: graphics.weak ? 1 : 2,
			lowPower: graphics.weak,
		});
		if (scene === null) return;

		let raf = 0;
		let loopId = 0;

		if (!graphics.reducedMotion) {
			loopId = graphics.nextLoopId();
			const frame = (time: number): void => {
				scene.paint(time);
				raf = requestAnimationFrame(frame);
			};
			graphics.startLoop(loopId);
			raf = requestAnimationFrame(frame);
		} else {
			// The instant, non-animated equivalent: one fixed pose of the sky,
			// re-painted (not animated) on resize so the backdrop can never smear.
			scene.paint(4200); // a hand-picked pose where the drift reads as depth
		}

		const onVisibility = (): void => {
			if (document.visibilityState === 'hidden') {
				if (raf !== 0) {
					cancelAnimationFrame(raf);
					raf = 0;
					graphics.stopLoop(loopId);
				}
			} else if (raf === 0 && !graphics.reducedMotion) {
				graphics.startLoop(loopId);
				const frame = (time: number): void => {
					scene.paint(time);
					raf = requestAnimationFrame(frame);
				};
				raf = requestAnimationFrame(frame);
			}
		};
		document.addEventListener('visibilitychange', onVisibility);

		let resizeRaf = 0;
		const onResize = (): void => {
			// Coalesce resize storms into one rebuild per frame (never per event).
			if (resizeRaf !== 0) cancelAnimationFrame(resizeRaf);
			resizeRaf = requestAnimationFrame(() => {
				resizeRaf = 0;
				if (scene.resize()) scene.paint(graphics.reducedMotion ? 4200 : performance.now());
			});
		};
		window.addEventListener('resize', onResize);

		return () => {
			if (raf !== 0) cancelAnimationFrame(raf);
			if (resizeRaf !== 0) cancelAnimationFrame(resizeRaf);
			document.removeEventListener('visibilitychange', onVisibility);
			window.removeEventListener('resize', onResize);
			if (loopId !== 0) graphics.stopLoop(loopId);
			scene.destroy();
		};
	});
</script>

<div class="starfield" data-testid="starfield" aria-hidden="true">
	<canvas class="sky" bind:this={canvas}></canvas>
</div>

<style>
	/* One square of sky behind the play area: the board grid floats over it.
	   `pointer-events: none` keeps every tile/HUD hit target underneath live. */
	.starfield {
		position: absolute;
		inset: -6%;
		z-index: 0;
		pointer-events: none;
		opacity: 0.85;
		mask-image: radial-gradient(circle at 50% 42%, #000 52%, transparent 76%);
	}
	.sky {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		display: block;
	}
</style>
