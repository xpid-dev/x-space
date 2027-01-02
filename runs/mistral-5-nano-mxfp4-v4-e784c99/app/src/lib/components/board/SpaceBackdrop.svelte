<script lang="ts">
	import { onMount } from 'svelte';

	let canvas = $state<HTMLCanvasElement | null>(null);

	interface Star {
		x: number;
		y: number;
		radius: number;
		alpha: number;
		layer: number;
	}

	onMount(() => {
		if (!canvas) return;
		const maybeContext = canvas.getContext('2d');
		if (!maybeContext) return;
		const context: CanvasRenderingContext2D = maybeContext;

		let width = 1;
		let height = 1;
		let frameId: number | null = null;
		let disposed = false;
		let stars: Star[] = [];

		function makeStars(): Star[] {
			let seed = 0x28c05;
			const random = () => {
				seed = (seed * 1664525 + 1013904223) >>> 0;
				return seed / 0x100000000;
			};
			const count = Math.min(110, Math.max(42, Math.floor((width * height) / 14_000)));
			return Array.from({ length: count }, () => ({
				x: random() * width,
				y: random() * height,
				radius: 0.35 + random() * 1.25,
				alpha: 0.22 + random() * 0.58,
				layer: Math.floor(random() * 3),
			}));
		}

		function resize(): void {
			if (!canvas || disposed) return;
			const bounds = canvas.getBoundingClientRect();
			width = Math.max(1, bounds.width);
			height = Math.max(1, bounds.height);
			const dpr = Math.min(window.devicePixelRatio, 2);
			const pixelWidth = Math.round(width * dpr);
			const pixelHeight = Math.round(height * dpr);
			if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
				canvas.width = pixelWidth;
				canvas.height = pixelHeight;
			}
			context.setTransform(dpr, 0, 0, dpr, 0, 0);
			stars = makeStars();
		}

		function render(time: number): void {
			context.clearRect(0, 0, width, height);
			context.fillStyle = 'rgba(6, 10, 19, 0.16)';
			context.fillRect(0, 0, width, height);

			const violet = context.createRadialGradient(
				width * 0.22,
				height * 0.28,
				0,
				width * 0.22,
				height * 0.28,
				Math.max(width, height) * 0.52,
			);
			violet.addColorStop(0, 'rgba(143, 123, 255, 0.10)');
			violet.addColorStop(0.48, 'rgba(143, 123, 255, 0.035)');
			violet.addColorStop(1, 'rgba(6, 10, 19, 0)');
			context.fillStyle = violet;
			context.fillRect(0, 0, width, height);

			const ion = context.createRadialGradient(
				width * 0.82,
				height * 0.72,
				0,
				width * 0.82,
				height * 0.72,
				Math.max(width, height) * 0.42,
			);
			ion.addColorStop(0, 'rgba(75, 225, 255, 0.055)');
			ion.addColorStop(1, 'rgba(6, 10, 19, 0)');
			context.fillStyle = ion;
			context.fillRect(0, 0, width, height);

			context.strokeStyle = 'rgba(75, 225, 255, 0.045)';
			context.lineWidth = 1;
			for (let index = 1; index < 6; index += 1) {
				const x = (width / 6) * index;
				context.beginPath();
				context.moveTo(x, 0);
				context.lineTo(x, height);
				context.stroke();
			}
			for (let index = 1; index < 5; index += 1) {
				const y = (height / 5) * index;
				context.beginPath();
				context.moveTo(0, y);
				context.lineTo(width, y);
				context.stroke();
			}
			context.beginPath();
			context.ellipse(
				width * 0.5,
				height * 0.52,
				width * 0.43,
				height * 0.19,
				-0.12,
				0,
				Math.PI * 2,
			);
			context.strokeStyle = 'rgba(143, 123, 255, 0.07)';
			context.stroke();

			for (const star of stars) {
				const travel = width + 24;
				const speed = star.layer === 0 ? 0.006 : star.layer === 1 ? 0.012 : 0.022;
				const x = ((star.x + time * speed + 12) % travel) - 12;
				const y = star.y + Math.sin(time * 0.00008 + star.layer) * (star.layer + 1);
				context.globalAlpha = star.alpha * (0.78 + star.layer * 0.11);
				context.fillStyle = star.layer === 2 ? '#8f7bff' : '#e9eefb';
				context.beginPath();
				context.arc(x, y, star.radius, 0, Math.PI * 2);
				context.fill();
			}
			context.globalAlpha = 1;
		}

		function frame(time: number): void {
			frameId = null;
			if (disposed || document.hidden) return;
			render(time);
			frameId = requestAnimationFrame(frame);
		}

		function start(): void {
			if (disposed || document.hidden || frameId !== null) return;
			frameId = requestAnimationFrame(frame);
		}

		function stop(): void {
			if (frameId !== null) cancelAnimationFrame(frameId);
			frameId = null;
		}

		function visibilityChanged(): void {
			if (document.hidden) stop();
			else start();
		}

		resize();
		const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize);
		observer?.observe(canvas);
		document.addEventListener('visibilitychange', visibilityChanged);
		window.addEventListener('resize', resize);
		start();

		return () => {
			disposed = true;
			stop();
			observer?.disconnect();
			document.removeEventListener('visibilitychange', visibilityChanged);
			window.removeEventListener('resize', resize);
			context.clearRect(0, 0, width, height);
		};
	});
</script>

<canvas bind:this={canvas} class="space-backdrop" data-space-backdrop aria-hidden="true"></canvas>

<style>
	.space-backdrop {
		position: absolute;
		inset: 0;
		z-index: 0;
		display: block;
		width: 100%;
		height: 100%;
		pointer-events: none;
	}
</style>
