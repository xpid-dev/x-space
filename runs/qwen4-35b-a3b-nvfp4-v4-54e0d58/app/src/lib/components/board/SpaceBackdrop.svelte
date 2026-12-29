<script lang="ts">
	import { createStarfield, type Starfield } from "$lib/graphics/starfield";
	import { graphics } from "$lib/stores/graphics.svelte";

	/**
	 * Animated space backdrop (docs/6-milestone-graphics.md §2): parallax
	 * starfield + nebula glow behind the board tiles. Mounted only while
	 * Enhanced Visuals is effective, so a mode toggle unmounts (and this
	 * effect's cleanup cancels the rAF loop, the visibility listener, and the
	 * resize observer — no leaks across toggles).
	 *
	 * The loop pauses on `visibilitychange` (hidden) and resumes on visible;
	 * `graphics.loops` / `graphics.paused` are diagnostics for the E2E
	 * teardown assertions (written here, read via the test seam — never
	 * read inside this effect, which would retrigger it).
	 */
	let canvas = $state<HTMLCanvasElement | undefined>(undefined);

	$effect(() => {
		const el = canvas;
		if (!el) return;
		const starfield: Starfield = createStarfield({ canvas: el });

		const onVisibility = (): void => {
			if (document.hidden) {
				starfield.stop();
				graphics.paused = true;
			} else {
				starfield.start();
				graphics.paused = false;
			}
		};
		document.addEventListener("visibilitychange", onVisibility);

		const observer = new ResizeObserver(() => starfield.resize());
		observer.observe(el);

		// Diagnostics: `loops` counts mounted backdrops (teardown assertions),
		// `paused` mirrors visibility. Written only — never read here, which
		// would retrigger the effect.
		graphics.loops += 1;
		if (document.hidden) {
			graphics.paused = true; // mounted while hidden: stay paused until visible
		} else {
			starfield.start();
		}

		return () => {
			starfield.stop();
			document.removeEventListener("visibilitychange", onVisibility);
			observer.disconnect();
			graphics.loops -= 1;
			graphics.paused = false;
		};
	});
</script>

<canvas bind:this={canvas} class="space-backdrop" data-testid="space-backdrop" aria-hidden="true"></canvas>