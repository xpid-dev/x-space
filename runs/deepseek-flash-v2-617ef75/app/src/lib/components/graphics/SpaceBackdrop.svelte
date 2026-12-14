<script lang="ts">
	import { onMount } from "svelte";
	import {
		acquireRafLoop,
		recordBackdropFrame,
		setBackdropMounted,
		setBackdropPaused,
	} from "$lib/graphics/diagnostics";
	import { createStarfieldScene } from "$lib/graphics/starfieldScene";

	let canvas = $state<HTMLCanvasElement | null>(null);

	onMount(() => {
		const el = canvas;
		if (!el) return;
		const scene = createStarfieldScene(el);
		if (!scene) return;

		let rafId: number | null = null;
		let releaseLoop: (() => void) | null = null;
		let lastTime = 0;
		let running = false;
		let paused = false;
		let disposed = false;

		const prefersReduced =
			typeof window.matchMedia === "function" &&
			window.matchMedia("(prefers-reduced-motion: reduce)").matches;

		setBackdropMounted(true);
		el.dataset.paused = "false";

		const frame = (now: number) => {
			rafId = null;
			if (!running || disposed) return;
			const dt = lastTime === 0 ? 1 / 60 : (now - lastTime) / 1000;
			lastTime = now;
			scene.step(dt);
			scene.draw();
			recordBackdropFrame();
			rafId = requestAnimationFrame(frame);
		};

		const stopLoop = () => {
			running = false;
			if (rafId !== null) {
				cancelAnimationFrame(rafId);
				rafId = null;
			}
			releaseLoop?.();
			releaseLoop = null;
		};

		const startLoop = () => {
			if (running || disposed || paused || prefersReduced) return;
			if (typeof document !== "undefined" && document.hidden) {
				paused = true;
				el.dataset.paused = "true";
				setBackdropPaused(true);
				return;
			}
			running = true;
			paused = false;
			el.dataset.paused = "false";
			setBackdropPaused(false);
			releaseLoop = acquireRafLoop();
			lastTime = 0;
			rafId = requestAnimationFrame(frame);
		};

		const onVisibilityChange = () => {
			if (document.hidden) {
				stopLoop();
				paused = true;
				el.dataset.paused = "true";
				setBackdropPaused(true);
			} else {
				paused = false;
				startLoop();
			}
		};

		const onResize = () => {
			scene.resize();
			if (!running) scene.draw();
		};

		const onPointerMove = (event: PointerEvent) => {
			const width = Math.max(1, window.innerWidth);
			const height = Math.max(1, window.innerHeight);
			scene.setPointer((event.clientX / width) * 2 - 1, (event.clientY / height) * 2 - 1);
		};

		const onPointerLeave = () => {
			scene.setPointer(0, 0);
		};

		if (prefersReduced) {
			scene.resize();
			scene.draw();
		} else {
			startLoop();
		}

		window.addEventListener("resize", onResize, { passive: true });
		window.addEventListener("pointermove", onPointerMove, { passive: true });
		document.addEventListener("pointerleave", onPointerLeave, { passive: true });
		document.addEventListener("visibilitychange", onVisibilityChange);

		return () => {
			disposed = true;
			stopLoop();
			window.removeEventListener("resize", onResize);
			window.removeEventListener("pointermove", onPointerMove);
			document.removeEventListener("pointerleave", onPointerLeave);
			document.removeEventListener("visibilitychange", onVisibilityChange);
			scene.dispose();
			setBackdropMounted(false);
			setBackdropPaused(false);
			el.dataset.paused = "false";
		};
	});
</script>

<canvas
	bind:this={canvas}
	class="space-backdrop"
	data-testid="space-backdrop"
	data-graphics-fx="backdrop"
	aria-hidden="true"
></canvas>
