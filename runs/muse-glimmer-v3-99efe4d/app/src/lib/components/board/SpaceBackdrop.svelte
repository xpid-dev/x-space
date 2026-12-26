<script lang="ts">
	import { onMount } from "svelte";
	import {
		effectiveDpr,
		generateNebulaBlobs,
		generateStars,
		starAlpha,
		starYAt,
		type Star,
	} from "$lib/view/starfield";

	/** Fixed seed: the field never reshuffles between resizes or sessions. */
	const SEED = 20_261_225;
	const STAR_COLORS = ["#dbeafe", "#fde68a", "#67e8f9"] as const;

	let wrapEl: HTMLDivElement | undefined = $state();
	let canvasEl: HTMLCanvasElement | undefined = $state();

	onMount(() => {
		if (!wrapEl || !canvasEl) return;
		const ctx = canvasEl.getContext("2d");
		if (!ctx) return;

		let stars: Star[] = [];
		let nebula: HTMLCanvasElement | null = null;
		let width = 0;
		let height = 0;
		let dpr = 1;
		let raf = 0;
		let running = false;
		let lastTimestamp = 0;
		let elapsed = 0;

		function buildNebula(): void {
			// Pre-rendered once per resize: radial gradients are expensive
			// to rebuild every frame, so the loop only blits this canvas.
			const offscreen = document.createElement("canvas");
			offscreen.width = Math.max(1, Math.round(width * dpr));
			offscreen.height = Math.max(1, Math.round(height * dpr));
			const nctx = offscreen.getContext("2d");
			if (!nctx) {
				nebula = null;
				return;
			}
			nctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			for (const blob of generateNebulaBlobs(width, height, SEED)) {
				const gradient = nctx.createRadialGradient(blob.x, blob.y, 0, blob.x, blob.y, blob.radius);
				gradient.addColorStop(0, blob.color);
				gradient.addColorStop(1, `${blob.color}00`);
				nctx.globalAlpha = blob.alpha;
				nctx.fillStyle = gradient;
				nctx.beginPath();
				nctx.arc(blob.x, blob.y, blob.radius, 0, Math.PI * 2);
				nctx.fill();
			}
			nctx.globalAlpha = 1;
			nebula = offscreen;
		}

		function resize(): void {
			if (!wrapEl) return;
			const rect = wrapEl.getBoundingClientRect();
			if (rect.width <= 0 || rect.height <= 0) return;
			dpr = effectiveDpr(window.devicePixelRatio);
			width = rect.width;
			height = rect.height;
			canvasEl!.width = Math.round(width * dpr);
			canvasEl!.height = Math.round(height * dpr);
			ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
			stars = generateStars(width, height, SEED);
			buildNebula();
		}

		function draw(): void {
			if (!ctx) return;
			ctx.clearRect(0, 0, width, height);
			if (nebula) ctx.drawImage(nebula, 0, 0, width, height);
			for (const star of stars) {
				ctx.globalAlpha = starAlpha(star, elapsed);
				ctx.fillStyle = STAR_COLORS[star.hue];
				ctx.beginPath();
				ctx.arc(star.x, starYAt(star, elapsed, height), star.radius, 0, Math.PI * 2);
				ctx.fill();
			}
			ctx.globalAlpha = 1;
		}

		function frame(timestamp: number): void {
			if (!running) return;
			if (lastTimestamp > 0) elapsed += (timestamp - lastTimestamp) / 1000;
			lastTimestamp = timestamp;
			draw();
			raf = requestAnimationFrame(frame);
		}

		function start(): void {
			if (running) return;
			running = true;
			// Reset the clock so resuming after a hidden tab does not jump.
			lastTimestamp = 0;
			raf = requestAnimationFrame(frame);
		}

		function stop(): void {
			running = false;
			cancelAnimationFrame(raf);
		}

		function onVisibilityChange(): void {
			if (document.hidden) stop();
			else start();
		}

		resize();
		const observer = new ResizeObserver(resize);
		observer.observe(wrapEl);
		document.addEventListener("visibilitychange", onVisibilityChange);
		start();

		return () => {
			stop();
			observer.disconnect();
			document.removeEventListener("visibilitychange", onVisibilityChange);
		};
	});
</script>

<!-- Sits behind the board grid (z-0); the grid renders at z-10 and tiles
     keep opaque fills, so the starfield reads through the board gaps and
     the HUD void without ever hurting tile legibility. -->
<div
	bind:this={wrapEl}
	data-testid="space-backdrop"
	class="pointer-events-none absolute inset-0 z-0 overflow-hidden"
	aria-hidden="true"
>
	<canvas bind:this={canvasEl} class="block h-full w-full"></canvas>
</div>
