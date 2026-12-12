<!--
@graceful-abstraction | Space Monopoly · M5 — the void behind the board

Two stacked `<canvas>` layers (a parallax `sky` field and an `fx` layer for the Warp
Flash, the Black Hole Pull and the markers flying between spaces), driven by *exactly
one* `requestAnimationFrame` chain, plus the DOM `+200 CR` badge for an Earth fly-by.
Everything here is decoration: the wrapper and both canvases are `pointer-events: none`
and `aria-hidden`, so no click, hover, scroll or popover target is ever intercepted, and
the board's own 28 spaces stay the interface.

`prefers-reduced-motion`, a software rasteriser, ≤4 cores or ≤4 GiB of RAM all resolve
to `Classic HUD` in `graphics/policy.ts`: on that platform this block mounts **no canvas
at all** (`data-visuals="classic"`), and `flightDuration` answers `0`, because a marker
that reaches its destination because the *game* says so was never an animation.
-->
<script lang="ts">
	import { DOZE_AFTER_MS, createFrameDriver, watchTab } from '$lib/graphics/animation';
	import { liveFrameClock, liveTab } from '$lib/graphics/adapters';
	import { flybyGrant, moving } from '$lib/graphics/flight';
	import { createRenderView, createStarfield, type Starfield } from '$lib/graphics/paint';
	import { createScene } from '$lib/graphics/scene';
	import type { GameState } from '$lib/engine/types';
	import type { VisualSettings } from '$lib/stores/graphics.svelte';
	import { cn } from '$lib/utils';

	let {
		/** The live match — a resumed save file is a board, not a scene. */
		game = undefined,
		/** What this browser is allowed to paint, and for how long. */
		visuals,
		class: className,
	}: {
		game?: GameState;
		visuals: VisualSettings;
		class?: string;
	} = $props();

	/** The stage's own box, so the void stops dead at its inside edge. */
	let stage = $state<HTMLDivElement | null>(null);
	let sky = $state<HTMLCanvasElement | null>(null);
	let fx = $state<HTMLCanvasElement | null>(null);

	/** `true` while the tab is hidden, which is the one reason the loop is ever parked. */
	let hidden = $state(false);

	/** `true` between `visibilitychange` → `hidden` and the loop's next frame. */
	const paused = $derived(hidden);

	/** How much paint this platform is allowed, which is the same answer twice. */
	const paint = $derived(visuals.paint);

	/** The Mission Grant this roll paid, which is the only text the void ever shows. */
	const grant = $derived(game === undefined ? 0 : flybyGrant(game));

	$effect(() => {
		const live = game;
		const settings = visuals;

		if (live === undefined || stage === null || settings.paint <= 0) return;


		const canvases = [sky, fx];
		if (canvases.every((canvas) => canvas === null)) return;

		const clock = liveFrameClock();
		const profile = settings.profile;
		const at = clock.now();

		// One `Scene` per surface, and one chain that drives them both: the sky carries
		// the parallax field (and the washes behind it), the fx layer the burn, the pit
		// and the markers.
		const layers = canvases.flatMap((canvas) => {
			if (canvas === null) return [];

			const context = canvas.getContext('2d', { alpha: true });
			if (context === null) return [];

			const field: Starfield | undefined =
				canvas === sky ? createStarfield(live.round, { depth: settings.depth, stars: settings.stars }) : undefined;

			const scene = createScene(live, profile, at, field);

			return scene === undefined ? [] : [{ canvas, context, scene }];
		});

		if (layers.length === 0) return;

		const ratio = Math.min(2, window.devicePixelRatio || 1);

		const driver = createFrameDriver(
			{
				inspect(time) {
					for (const layer of layers) {
						const { canvas, context, scene } = layer;

						scene.paint(context, createRenderView(canvas.clientWidth, canvas.clientHeight, ratio), time);
					}
				},
				moving() {
					return moving(live, clock.now() - at, profile);
				},
			},
			clock,
		);

		driver.start();

		// A hidden tab is not a *paused* loop: a frame delivered to a tab nobody is
		// looking at is dropped, and a hidden page never asks for the next one. The
		// teardown below hands the listener back too, which is what makes "no animation
		// may leak when the mode is toggled off or the page is left" a checkable claim.
		const tab = liveTab();

		function visibility(): void {
			hidden = tab?.visibilityState() === 'hidden';

			// A hidden tab is not a *paused* loop: a frame delivered to a tab nobody is
			// looking at is dropped, and a hidden page never asks for the next one.
			if (hidden) driver.doze(0);
			else driver.start();
		}

		const stopTab = tab === undefined ? undefined : watchTab(tab, visibility);

		// The board's box is fluid, and the void is painted *in* it: a resize that
		// leaves the canvases at their old size would paint a starfield out of step with
		// the grid behind it, so a resize wakes the loop and the loop re-measures.
		const observer = new ResizeObserver(() => {
			if (hidden) return;

			// The board's box is fluid, and the void is painted *in* it: a resize that
			// leaves the canvases at their old size would paint a starfield out of step
			// with the grid behind it, so a resize re-parks the loop and wakes it again.
			driver.doze(DOZE_AFTER_MS);
			driver.start();
		});

		observer.observe(stage);

		return () => {
			driver.stop();
			observer.disconnect();
			stopTab?.();
		};
	});

</script>

<div
	bind:this={stage}
	class={cn('backdrop', className)}
	data-testid="space-backdrop"
	data-visuals={visuals.mode}
	data-quality={visuals.tier}
	data-paused={paused}
	aria-hidden="true"
>
	{#if paint > 0}
		<canvas class="backdrop__sky" bind:this={sky} data-testid="backdrop-sky"></canvas>
		<canvas class="backdrop__fx" bind:this={fx} data-testid="backdrop-fx"></canvas>
	{/if}

	{#if grant > 0}
		<p class="backdrop__grant" data-testid="grant-badge" aria-hidden="true">+{grant} CR</p>
	{/if}
</div>

<style>
	/* The void is *behind* the game: it never wins a hit test, and it is never read
	   out. `aria-hidden` keeps it out of the accessibility tree, `pointer-events: none`
	   keeps it out of the way of a popover, and the guardrail below (mirrored verbatim
	   in `src/app.css`) keeps it out of the compositor's budget. */
	.backdrop {
		position: absolute;
		inset: 0;
		z-index: 0;
		pointer-events: none;
		overflow: hidden;
	}

	.backdrop :global(canvas) {
		position: absolute;
		inset: 0;
		display: block;
		width: 100%;
		height: 100%;
	}

	.backdrop__grant {
		position: absolute;
		top: 38%;
		left: 50%;
		z-index: 30;
		translate: -50% -50%;
		border: 1px solid var(--edge);
		background: var(--well);
		padding: 0.1rem 0.4rem;
		font-family: var(--font-mono);
		font-size: 0.5rem;
		line-height: 1;
		color: var(--signal);
		white-space: nowrap;
		pointer-events: none;
	}

	@media (prefers-reduced-motion: reduce) {
		.backdrop,
		.backdrop canvas,
		.backdrop__grant {
			animation: none;
			transition: none;
			filter: none;
			backdrop-filter: none;
		}
	}
</style>
