<script lang="ts">
	let { active }: { active: boolean } = $props();
	let canvas: HTMLCanvasElement;

	interface Star {
		x: number;
		y: number;
		size: number;
		depth: number;
		alpha: number;
	}

	$effect(() => {
		const element = canvas;
		if (!active || !element) return;
		const context = element.getContext("2d");
		if (!context) return;
		let disposed = false;
		let visible = !document.hidden;
		let frame: number | null = null;
		let width = 1;
		let height = 1;
		let stars: Star[] = [];
		let nebula: CanvasGradient | null = null;

		const stop = () => {
			if (frame !== null) cancelAnimationFrame(frame);
			frame = null;
			element.dataset.raf = "idle";
		};
		const start = () => {
			if (disposed || !visible || frame !== null) return;
			element.dataset.raf = "running";
			frame = requestAnimationFrame(draw);
		};
		const resize = () => {
			const bounds = element.getBoundingClientRect();
			width = Math.max(1, bounds.width);
			height = Math.max(1, bounds.height);
			const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
			element.width = Math.round(width * dpr);
			element.height = Math.round(height * dpr);
			context.setTransform(dpr, 0, 0, dpr, 0, 0);
			let seed = 0x51a7;
			const random = () => {
				seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
				return seed / 0x100000000;
			};
			const count = Math.min(96, Math.max(32, Math.floor((width * height) / 16000)));
			stars = Array.from({ length: count }, () => ({
				x: random() * width,
				y: random() * height,
				size: 0.5 + random() * 1.4,
				depth: 0.2 + random() * 0.8,
				alpha: 0.25 + random() * 0.65,
			}));
			nebula = context.createRadialGradient(
				width * 0.72,
				height * 0.28,
				0,
				width * 0.72,
				height * 0.28,
				Math.max(width, height) * 0.65,
			);
			nebula.addColorStop(0, "rgba(62, 105, 160, 0.13)");
			nebula.addColorStop(0.45, "rgba(78, 50, 130, 0.055)");
			nebula.addColorStop(1, "rgba(20, 30, 60, 0)");
		};
		const draw = (time: number) => {
			frame = null;
			if (disposed || !visible) return;
			context.clearRect(0, 0, width, height);
			if (nebula) {
				context.fillStyle = nebula;
				context.fillRect(0, 0, width, height);
			}
			for (const star of stars) {
				const drift = time * 0.000004 * star.depth;
				const x = (star.x + drift * width) % width;
				const y = (star.y + drift * height * 0.35) % height;
				context.globalAlpha = star.alpha;
				context.fillStyle = star.depth > 0.65 ? "#b9e7ff" : "#d8e4ff";
				context.beginPath();
				context.arc(x, y, star.size * star.depth, 0, Math.PI * 2);
				context.fill();
			}
			context.globalAlpha = 1;
			start();
		};
		const onVisibilityChange = () => {
			visible = !document.hidden;
			if (visible) start();
			else stop();
		};
		resize();
		document.addEventListener("visibilitychange", onVisibilityChange);
		const observer =
			typeof ResizeObserver === "undefined" ? null : new ResizeObserver(resize);
		if (observer) observer.observe(element);
		else window.addEventListener("resize", resize);
		start();
		return () => {
			disposed = true;
			stop();
			document.removeEventListener("visibilitychange", onVisibilityChange);
			observer?.disconnect();
			if (!observer) window.removeEventListener("resize", resize);
		};
	});
</script>

<canvas
	bind:this={canvas}
	class="space-backdrop"
	data-testid="space-backdrop"
	data-raf="idle"
	aria-hidden="true"
></canvas>

<style>
	.space-backdrop {
		position: absolute;
		z-index: 0;
		inset: 0;
		display: block;
		width: 100%;
		height: 100%;
		pointer-events: none;
	}
</style>
