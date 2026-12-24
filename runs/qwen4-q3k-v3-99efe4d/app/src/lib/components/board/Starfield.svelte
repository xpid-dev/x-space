<script lang="ts">
	import { graphics } from "$lib/stores/graphics.svelte";

	/**
	 * Milestone 5 animated space backdrop — a lightweight Canvas 2D parallax
	 * starfield with a pre-rendered nebula wash. Mounted only in Enhanced
	 * Visuals (Board gates on `graphics.effective`), behind the tile grid.
	 *
	 * Performance guardrails: device pixel ratio capped at 1.5, star count
	 * scaled by viewport area (hard-capped), the nebula pre-rendered once per
	 * resize (one `drawImage` per frame), and the rAF loop paused — not just
	 * throttled — on `visibilitychange`. Every listener, observer, and frame
	 * handle is cancelled in the effect cleanup, so toggling the mode off or
	 * unmounting the board leaves zero loops behind.
	 *
	 * Test seam: the loop callback carries `__xspaceStarfield` so an E2E rAF
	 * probe can distinguish backdrop frames from any other page activity.
	 */

	interface Star {
		x: number;
		y: number;
		r: number;
		a: number;
		tw: number;
		phase: number;
		dirX: number;
		dirY: number;
	}

	/** Per-parallax-layer drift speed (px/s), tint, and star density. */
	const LAYERS = [
		{ speed: 4.5, color: "oklch(0.75 0.03 250 / 0.55)", density: 1 / 16000, rMin: 0.4, rMax: 0.9 },
		{ speed: 10, color: "oklch(0.88 0.04 235 / 0.75)", density: 1 / 26000, rMin: 0.6, rMax: 1.3 },
		{ speed: 18, color: "oklch(0.95 0.02 220 / 0.95)", density: 1 / 42000, rMin: 0.9, rMax: 1.8 },
	] as const;

	const STAR_CAP = 240;
	const DPR_CAP = 1.5;
	const TAU = Math.PI * 2;

	let canvas = $state<HTMLCanvasElement | null>(null);

	$effect(() => {
		const node = canvas;
		if (node === null) return;
		const ctx = node.getContext("2d");
		if (ctx === null) return;

		// Reduced motion (defensive — Board already gates mounting) gets one
		// static frame instead of a loop.
		const allowMotion = !graphics.reducedMotion;

		let width = 0;
		let height = 0;
		let stars: Star[][] = [];
		let nebula: HTMLCanvasElement | null = null;
		let rafId = 0;
		let running = false;

		// Arrow consts (not hoisted function declarations) so the `node`/`ctx`
		// null narrowing above flows into their bodies.
		const buildScene = (): void => {
			const rect = node.getBoundingClientRect();
			width = Math.max(1, rect.width);
			height = Math.max(1, rect.height);
			const dpr = Math.min(window.devicePixelRatio || 1, DPR_CAP);
			node.width = Math.round(width * dpr);
			node.height = Math.round(height * dpr);
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

			// Star count scales with area, capped so phones stay trivial.
			const area = width * height;
			stars = LAYERS.map((layer) => {
				const count = Math.min(STAR_CAP, Math.round(area * layer.density));
				const layerStars: Star[] = [];
				for (let i = 0; i < count; i++) {
					layerStars.push({
						x: Math.random() * width,
						y: Math.random() * height,
						r: layer.rMin + Math.random() * (layer.rMax - layer.rMin),
						a: 0.5 + Math.random() * 0.5,
						tw: 0.4 + Math.random() * 1.4,
						phase: Math.random() * TAU,
						dirX: 0.75 + Math.random() * 0.5,
						dirY: 0.2 + Math.random() * 0.35,
					});
				}
				return layerStars;
			});

			// Nebula: pre-rendered wash of three soft glows (one drawImage/frame).
			const off = document.createElement("canvas");
			off.width = Math.round(width * dpr);
			off.height = Math.round(height * dpr);
			const octx = off.getContext("2d");
			if (octx !== null) {
				octx.setTransform(dpr, 0, 0, dpr, 0, 0);
				const blobs: Array<[number, number, number, string]> = [
					[0.74, 0.16, 0.55, "oklch(0.55 0.18 285 / 0.13)"],
					[0.12, 0.88, 0.45, "oklch(0.7 0.14 220 / 0.10)"],
					[0.48, 0.52, 0.38, "oklch(0.75 0.12 330 / 0.06)"],
				];
				for (const [fx, fy, fr, tint] of blobs) {
					const gradient = octx.createRadialGradient(
						width * fx,
						height * fy,
						0,
						width * fx,
						height * fy,
						Math.max(width, height) * fr,
					);
					gradient.addColorStop(0, tint);
					gradient.addColorStop(1, "transparent");
					octx.fillStyle = gradient;
					octx.fillRect(0, 0, width, height);
				}
				nebula = off;
			}
		};

		const draw = (now: number): void => {
			ctx.clearRect(0, 0, width, height);
			if (nebula !== null) {
				// Slow breathing glow — the nebula never drifts, only pulses.
				ctx.globalAlpha = 0.85 + 0.15 * Math.sin(now * 0.00022);
				ctx.drawImage(nebula, 0, 0, width, height);
				ctx.globalAlpha = 1;
			}
			const seconds = now * 0.001;
			for (let layerIndex = 0; layerIndex < LAYERS.length; layerIndex++) {
				const layer = LAYERS[layerIndex];
				const layerStars = stars[layerIndex];
				if (layerStars === undefined) continue;
				ctx.fillStyle = layer.color;
				for (const star of layerStars) {
					const drift = seconds * layer.speed;
					const x = (((star.x - drift * star.dirX) % width) + width) % width;
					const y = (((star.y - drift * star.dirY) % height) + height) % height;
					const twinkle = 0.72 + 0.28 * Math.sin(seconds * star.tw + star.phase);
					ctx.globalAlpha = star.a * twinkle;
					if (star.r > 1.1) {
						ctx.beginPath();
						ctx.arc(x, y, star.r, 0, TAU);
						ctx.fill();
					} else {
						ctx.fillRect(x - star.r, y - star.r, star.r * 2, star.r * 2);
					}
				}
			}
			ctx.globalAlpha = 1;
		};

		const loop = (now: number): void => {
			if (!running) return;
			draw(now);
			rafId = requestAnimationFrame(loop);
		};
		// E2E observability seam: the rAF probe tags backdrop frames by this.
		(loop as { __xspaceStarfield?: boolean }).__xspaceStarfield = true;

		function start(): void {
			if (running || !allowMotion || document.hidden) return;
			running = true;
			rafId = requestAnimationFrame(loop);
		}

		function stop(): void {
			running = false;
			cancelAnimationFrame(rafId);
		}

		const onVisibility = (): void => {
			if (document.hidden) stop();
			else start();
		};

		const observer = new ResizeObserver(() => {
			buildScene();
			if (!running) draw(performance.now());
		});

		buildScene();
		observer.observe(node);
		document.addEventListener("visibilitychange", onVisibility);
		if (allowMotion) start();
		else draw(performance.now());

		return () => {
			observer.disconnect();
			document.removeEventListener("visibilitychange", onVisibility);
			stop();
			nebula = null;
			stars = [];
		};
	});
</script>

<canvas class="starfield" bind:this={canvas} data-testid="starfield" aria-hidden="true"></canvas>