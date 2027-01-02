<script lang="ts">
	import { generateStars, starAlpha, starPosition, type Star } from "$lib/graphics/starfield";

	let canvas = $state<HTMLCanvasElement | null>(null);

	$effect(() => {
		if (!canvas) return;
		const ctx = canvas.getContext("2d");
		if (!ctx) return;
		const stars: Star[] = generateStars();
		let raf = 0;
		let running = false;
		let start = 0;
		let width = 0;
		let height = 0;
		const resize = (): void => {
			if (!canvas) return;
			const dpr = Math.min(window.devicePixelRatio || 1, 2);
			const rect = canvas.getBoundingClientRect();
			width = Math.max(1, rect.width);
			height = Math.max(1, rect.height);
			canvas.width = Math.round(width * dpr);
			canvas.height = Math.round(height * dpr);
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		};
		const draw = (now: number): void => {
			if (!running) return;
			if (!start) start = now;
			const t = (now - start) / 1000;
			ctx.clearRect(0, 0, width, height);
			// Subtle nebula glow (violet + ion), painted once per frame.
			const nebula = ctx.createRadialGradient(width * 0.72, height * 0.18, 0, width * 0.72, height * 0.18, width * 0.55);
			nebula.addColorStop(0, "rgba(143,123,255,0.28)");
			nebula.addColorStop(1, "rgba(143,123,255,0)");
			ctx.fillStyle = nebula;
			ctx.fillRect(0, 0, width, height);
			const nebula2 = ctx.createRadialGradient(width * 0.18, height * 0.85, 0, width * 0.18, height * 0.85, width * 0.5);
			nebula2.addColorStop(0, "rgba(75,225,255,0.20)");
			nebula2.addColorStop(1, "rgba(75,225,255,0)");
			ctx.fillStyle = nebula2;
			ctx.fillRect(0, 0, width, height);
			for (const star of stars) {
				const pos = starPosition(star, t);
				const alpha = Math.max(0, Math.min(1, starAlpha(star, t)));
				if (star.layer >= 2) {
					// Soft halo on near stars so they read as glow, not pixels.
					ctx.globalAlpha = alpha * 0.18;
					ctx.fillStyle = "#d9f6ff";
					ctx.beginPath();
					ctx.arc(pos.x * width, pos.y * height, star.r * 3.2, 0, Math.PI * 2);
					ctx.fill();
				}
				ctx.globalAlpha = alpha;
				ctx.fillStyle = star.layer >= 2 ? "#eafaff" : "#b8c4da";
				ctx.beginPath();
				ctx.arc(pos.x * width, pos.y * height, star.r, 0, Math.PI * 2);
				ctx.fill();
			}
			ctx.globalAlpha = 1;
			raf = requestAnimationFrame(draw);
		};
		const startLoop = (): void => {
			if (running) return;
			running = true;
			start = 0;
			raf = requestAnimationFrame(draw);
		};
		const stopLoop = (): void => {
			running = false;
			cancelAnimationFrame(raf);
		};
		const onVisibility = (): void => {
			if (document.hidden) stopLoop();
			else startLoop();
		};
		resize();
		startLoop();
		const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
		observer?.observe(canvas);
		document.addEventListener("visibilitychange", onVisibility);
		return () => {
			stopLoop();
			observer?.disconnect();
			document.removeEventListener("visibilitychange", onVisibility);
			ctx.clearRect(0, 0, width, height);
		};
	});
</script>

<canvas bind:this={canvas} class="starfield" aria-hidden="true"></canvas>

<style>
	.starfield {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		z-index: 0;
		pointer-events: none;
	}
</style>
