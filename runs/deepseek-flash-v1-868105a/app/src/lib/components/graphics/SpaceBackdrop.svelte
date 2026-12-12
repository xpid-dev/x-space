<script lang="ts">
	let canvas = $state<HTMLCanvasElement | null>(null);

	$effect(() => {
		const canvasEl = canvas;
		if (!canvasEl) return;
		const node: HTMLCanvasElement = canvasEl;

		const context = node.getContext("2d", { alpha: true });
		if (!context) return;

		const reduceQuery =
			typeof window.matchMedia === "function"
				? window.matchMedia("(prefers-reduced-motion: reduce)")
				: null;
		const reduceMotion = reduceQuery?.matches === true;

		let width = 0;
		let height = 0;
		let raf = 0;
		let last = 0;
		let elapsed = 0;
		let visible = document.visibilityState !== "hidden" && document.hidden !== true;
		let nebula: HTMLCanvasElement | null = null;

		interface Star {
			x: number;
			y: number;
			size: number;
			speed: number;
			alpha: number;
			phase: number;
			layer: number;
		}

		let stars: Star[] = [];
		const layerColors = ["rgba(186, 230, 253, 0.9)", "rgba(224, 231, 255, 0.8)", "rgba(255, 255, 255, 0.95)"];

		const dpr = Math.min(window.devicePixelRatio || 1, 2);

		function buildNebula(cssWidth: number, cssHeight: number): HTMLCanvasElement | null {
			if (typeof document === "undefined") return null;
			const layer = document.createElement("canvas");
			layer.width = Math.max(1, Math.round(cssWidth * dpr));
			layer.height = Math.max(1, Math.round(cssHeight * dpr));
			const ctx = layer.getContext("2d");
			if (!ctx) return null;
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

			const blobs = [
				{
					x: cssWidth * 0.24,
					y: cssHeight * 0.22,
					r: Math.max(cssWidth, cssHeight) * 0.42,
					color: "56, 189, 248",
					alpha: 0.13,
				},
				{
					x: cssWidth * 0.78,
					y: cssHeight * 0.38,
					r: Math.max(cssWidth, cssHeight) * 0.36,
					color: "168, 85, 247",
					alpha: 0.11,
				},
				{
					x: cssWidth * 0.52,
					y: cssHeight * 0.86,
					r: Math.max(cssWidth, cssHeight) * 0.4,
					color: "244, 114, 182",
					alpha: 0.07,
				},
			];

			for (const blob of blobs) {
				const gradient = ctx.createRadialGradient(blob.x, blob.y, 0, blob.x, blob.y, blob.r);
				gradient.addColorStop(0, `rgba(${blob.color}, ${blob.alpha})`);
				gradient.addColorStop(0.55, `rgba(${blob.color}, ${blob.alpha * 0.35})`);
				gradient.addColorStop(1, `rgba(${blob.color}, 0)`);
				ctx.fillStyle = gradient;
				ctx.fillRect(0, 0, cssWidth, cssHeight);
			}
			return layer;
		}

		function resize(): void {
			if (!node) return;
			const cssWidth = node.clientWidth || window.innerWidth;
			const cssHeight = node.clientHeight || window.innerHeight;
			if (cssWidth === width && cssHeight === height && stars.length > 0) return;

			width = cssWidth;
			height = cssHeight;
			node.width = Math.max(1, Math.round(width * dpr));
			node.height = Math.max(1, Math.round(height * dpr));
			nebula = buildNebula(width, height);

			const density = Math.round((width * height) / 13_500);
			const count = Math.max(58, Math.min(170, density));
			stars = Array.from({ length: count }, (_, index) => {
				const layer = index % 3;
				return {
					x: Math.random(),
					y: Math.random(),
					size: (layer === 2 ? 1.6 : layer === 1 ? 1.1 : 0.75) * (0.8 + Math.random() * 0.7),
					speed: layer === 2 ? 15 : layer === 1 ? 8 : 3.5,
					alpha: layer === 2 ? 0.9 : layer === 1 ? 0.62 : 0.42,
					phase: Math.random() * Math.PI * 2,
					layer,
				};
			});
		}

		function paint(): void {
			if (!context) return;
			context.setTransform(dpr, 0, 0, dpr, 0, 0);
			context.clearRect(0, 0, width, height);

			if (nebula) {
				const driftX = Math.sin(elapsed * 0.018) * 14;
				const driftY = Math.cos(elapsed * 0.014) * 9;
				context.drawImage(nebula, driftX, driftY, width, height);
			}

			for (let layer = 0; layer < 3; layer += 1) {
				context.fillStyle = layerColors[layer] ?? layerColors[0]!;
				const speed = layer === 2 ? 15 : layer === 1 ? 8 : 3.5;
				for (const star of stars) {
					if (star.layer !== layer) continue;
					const drift = (star.x * width + elapsed * speed) % (width + 24);
					const x = drift - 12;
					const y = star.y * height + Math.sin(elapsed * 0.6 + star.phase) * (layer + 1) * 0.7;
					context.globalAlpha =
						star.alpha * (0.68 + 0.32 * Math.sin(elapsed * 1.4 + star.phase));
					context.fillRect(x, y, star.size, star.size);
				}
			}
			context.globalAlpha = 1;
		}

		function frame(timestamp: number): void {
			if (!visible) {
				raf = 0;
				node.dataset.running = "false";
				return;
			}
			if (last === 0) last = timestamp;
			elapsed += Math.min((timestamp - last) / 1000, 0.05);
			last = timestamp;
			paint();
			raf = requestAnimationFrame(frame);
		}

		function start(): void {
			if (reduceMotion || raf !== 0 || !visible) {
				node.dataset.running = "false";
				return;
			}
			node.dataset.running = "true";
			last = 0;
			raf = requestAnimationFrame(frame);
		}

		function stop(): void {
			if (raf !== 0) cancelAnimationFrame(raf);
			raf = 0;
			last = 0;
			node.dataset.running = "false";
		}

		function onVisibility(): void {
			visible = document.visibilityState !== "hidden" && document.hidden !== true;
			if (visible) start();
			else stop();
		}

		function onResize(): void {
			resize();
			paint();
		}

		resize();
		paint();
		start();

		let observer: ResizeObserver | null = null;
		if (typeof ResizeObserver !== "undefined") {
			observer = new ResizeObserver(onResize);
			observer.observe(node);
		} else {
			window.addEventListener("resize", onResize);
		}
		document.addEventListener("visibilitychange", onVisibility);
		window.addEventListener("pagehide", stop);
		window.addEventListener("pageshow", start);

		return () => {
			stop();
			observer?.disconnect();
			window.removeEventListener("resize", onResize);
			document.removeEventListener("visibilitychange", onVisibility);
			window.removeEventListener("pagehide", stop);
			window.removeEventListener("pageshow", start);
		};
	});
</script>

<canvas
	bind:this={canvas}
	class="space-backdrop"
	data-testid="space-backdrop"
	data-running="false"
	aria-hidden="true"
></canvas>

<style>
	.space-backdrop {
		position: fixed;
		z-index: -1;
		inset: 0;
		width: 100%;
		height: 100%;
		pointer-events: none;
		opacity: 0.85;
	}
</style>
