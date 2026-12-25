<script lang="ts">
	import {
		createBackdropField,
		pointerParallax,
		STAR_COLORS,
		wrapSpan,
		type BackdropField,
	} from "./backdropField";

	let canvasEl: HTMLCanvasElement | undefined = $state();
	let paused = $state(true);

	$effect(() => {
		const canvas = canvasEl;
		if (!canvas) return;
		const ctx = canvas.getContext("2d");
		if (!ctx) return;
		if (
			typeof window.matchMedia === "function" &&
			window.matchMedia("(prefers-reduced-motion: reduce)").matches
		) {
			return;
		}

		const field: BackdropField = createBackdropField();
		let width = 1;
		let height = 1;
		let raf: number | null = null;
		let running = false;
		let lastTime = 0;
		let time = 0;
		let pointerX = 0;
		let pointerY = 0;
		let targetX = 0;
		let targetY = 0;
		let nebulaLayer: HTMLCanvasElement | null = null;

		const buildNebula = (w: number, h: number, dpr: number): HTMLCanvasElement | null => {
			const layer = document.createElement("canvas");
			layer.width = Math.max(1, Math.round(w * dpr));
			layer.height = Math.max(1, Math.round(h * dpr));
			const layerCtx = layer.getContext("2d");
			if (!layerCtx) return null;
			layerCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
			const span = Math.max(w, h);
			for (const blob of field.nebula) {
				const cx = blob.x * w;
				const cy = blob.y * h;
				const radius = blob.radius * span;
				const gradient = layerCtx.createRadialGradient(cx, cy, 0, cx, cy, radius);
				gradient.addColorStop(0, `rgba(${blob.rgb}, ${blob.alpha.toFixed(3)})`);
				gradient.addColorStop(0.45, `rgba(${blob.rgb}, ${(blob.alpha * 0.38).toFixed(3)})`);
				gradient.addColorStop(1, `rgba(${blob.rgb}, 0)`);
				layerCtx.fillStyle = gradient;
				layerCtx.fillRect(0, 0, w, h);
			}
			return layer;
		};

		const draw = (now: number): void => {
			const dt = lastTime === 0 ? 16 : Math.min(48, now - lastTime);
			lastTime = now;
			time += dt;
			pointerX += (targetX - pointerX) * 0.045;
			pointerY += (targetY - pointerY) * 0.045;

			ctx.clearRect(0, 0, width, height);
			if (nebulaLayer) {
				ctx.globalAlpha = 0.86 + Math.sin(time * 0.00016) * 0.1;
				const driftX = Math.sin(time * 0.000045) * width * 0.012 + pointerX * 10;
				const driftY = Math.cos(time * 0.000037) * height * 0.01 + pointerY * 8;
				ctx.drawImage(nebulaLayer, driftX - 18, driftY - 14, width + 36, height + 28);
				ctx.globalAlpha = 1;
			}

			for (const star of field.stars) {
				const depth = star.depth;
				const x = wrapSpan(
					star.x * width + time * 0.0045 * (0.3 + depth) + pointerX * (6 + depth * 22),
					width,
				);
				const y = wrapSpan(
					star.y * height + time * 0.0016 * (0.3 + depth) + pointerY * (4 + depth * 16),
					height,
				);
				const twinkle = 0.56 + 0.44 * Math.sin(time * star.speed + star.phase);
				ctx.globalAlpha = star.alpha * twinkle;
				ctx.fillStyle = STAR_COLORS[star.color] ?? "#f8fafc";
				const radius = star.radius * (0.82 + depth * 0.42);
				if (radius < 1.1) {
					ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
				} else {
					ctx.beginPath();
					ctx.arc(x, y, radius, 0, Math.PI * 2);
					ctx.fill();
				}
			}
			ctx.globalAlpha = 1;
		};

		const resize = (): void => {
			const host = canvas.parentElement ?? canvas;
			const rect = host.getBoundingClientRect();
			if (rect.width <= 0 || rect.height <= 0) return;
			const dpr = Math.min(2, window.devicePixelRatio || 1);
			width = Math.max(1, Math.round(rect.width));
			height = Math.max(1, Math.round(rect.height));
			const physicalW = Math.max(1, Math.round(width * dpr));
			const physicalH = Math.max(1, Math.round(height * dpr));
			if (canvas.width !== physicalW || canvas.height !== physicalH) {
				canvas.width = physicalW;
				canvas.height = physicalH;
			}
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			nebulaLayer = buildNebula(width, height, dpr);
			if (!running) draw(performance.now());
		};

		const isHidden = (): boolean =>
			document.hidden || document.visibilityState === "hidden";

		const schedule = (): void => {
			if (!running || raf !== null) return;
			raf = requestAnimationFrame(frame);
		};

		const frame = (now: number): void => {
			raf = null;
			if (!running) return;
			draw(now);
			schedule();
		};

		const pause = (): void => {
			running = false;
			paused = true;
			if (raf !== null) {
				cancelAnimationFrame(raf);
				raf = null;
			}
		};

		const resume = (): void => {
			if (running || isHidden()) return;
			running = true;
			paused = false;
			lastTime = 0;
			schedule();
		};

		const onVisibility = (): void => {
			if (isHidden()) pause();
			else resume();
		};

		const onPointerMove = (event: PointerEvent): void => {
			const host = canvas.parentElement ?? canvas;
			const rect = host.getBoundingClientRect();
			const [x, y] = pointerParallax(
				event.clientX - rect.left,
				event.clientY - rect.top,
				rect.width,
				rect.height,
			);
			targetX = x;
			targetY = y;
		};

		const observer =
			typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => resize());
		observer?.observe(canvas.parentElement ?? canvas);
		document.addEventListener("visibilitychange", onVisibility);
		window.addEventListener("pointermove", onPointerMove, { passive: true });

		resize();
		if (isHidden()) pause();
		else resume();

		return () => {
			running = false;
			if (raf !== null) {
				cancelAnimationFrame(raf);
				raf = null;
			}
			observer?.disconnect();
			document.removeEventListener("visibilitychange", onVisibility);
			window.removeEventListener("pointermove", onPointerMove);
			nebulaLayer = null;
		};
	});
</script>

<canvas
	bind:this={canvasEl}
	class="space-backdrop"
	data-testid="space-backdrop"
	data-paused={paused ? "true" : "false"}
	aria-hidden="true"
></canvas>

<style>
	.space-backdrop {
		position: absolute;
		inset: 0;
		z-index: 0;
		width: 100%;
		height: 100%;
		pointer-events: none;
		opacity: 0.92;
		animation: backdrop-in 520ms ease-out both;
	}

	@keyframes backdrop-in {
		from {
			opacity: 0;
		}
		to {
			opacity: 0.92;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.space-backdrop {
			animation: none;
			display: none;
		}
	}
</style>
