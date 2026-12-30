<script lang="ts">
	/**
	 * Adaptive perimeter board: a CSS grid ring that reflows to the container's aspect
	 * (pure geometry math in ./geometry.ts), with the Command Deck reserved in the
	 * interior void — it can never overlap tiles or drop below the board.
	 */
	import { SPACES } from '$lib/engine/board';
	import { computeRent } from '$lib/engine/economy';
	import { BLACK_HOLE_INDEX, EARTH_INDEX } from '$lib/engine/types';
	import type { Player } from '$lib/engine/types';
	import { graphics } from '$lib/motion/graphics.svelte';
	import { WARP_STREAK_ENHANCED_MS, WARP_STREAK_MS } from '$lib/motion/turn-timing';
	import { game } from '$lib/stores/game.svelte';
	import type { Snippet } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import Tile from './Tile.svelte';
	import { cellFor, centerVoid, ringGeometryFor, streakGeometry } from './geometry';

	let { children }: { children: Snippet } = $props();

	let container = $state<HTMLDivElement | null>(null);
	let aspect = $state(1.4);
	let boardPx = $state({ width: 0, height: 0 });

	$effect(() => {
		const node = container;
		if (!node) {
			return;
		}
		const observer = new ResizeObserver((entries) => {
			const entry = entries[0];
			if (!entry) {
				return;
			}
			const { width, height } = entry.contentRect;
			if (width > 0 && height > 0) {
				aspect = width / height;
				boardPx = { width, height };
			}
		});
		observer.observe(node);
		return () => observer.disconnect();
	});

	const geometry = $derived(ringGeometryFor(aspect));
	const voidArea = $derived(centerVoid(geometry.cols, geometry.rows));

	/**
	 * M5 REV-1: the luminous violet-cyan warp streak across the board axis
	 * (docs/6-milestone-graphics.md §3), rendered for exactly the Choreographer's
	 * streak beat (plan.warpStreakMs) between the two wormhole cells.
	 */
	const warpStreak = $derived.by(() => {
		const warp = game.choreo.warp;
		if (!game.choreo.warpStreak || warp === null || boardPx.width <= 0 || boardPx.height <= 0) {
			return null;
		}
		return {
			...streakGeometry(
				warp.from,
				warp.to,
				geometry.cols,
				geometry.rows,
				boardPx.width,
				boardPx.height,
			),
			durationMs: graphics.effective === 'enhanced' ? WARP_STREAK_ENHANCED_MS : WARP_STREAK_MS,
		};
	});

	/** Ring index → docked ships, plus the single ship currently in flight. */
	const fleet = $derived.by(() => {
		const state = game.state;
		const choreo = game.choreo;
		const docked = new SvelteMap<number, Player[]>();
		const flying = new SvelteMap<number, Player>();
		if (state) {
			for (const player of state.players) {
				const flightTile = choreo.flightPlayer === player.id ? choreo.flightTile : null;
				if (flightTile !== null) {
					flying.set(flightTile, player);
					continue;
				}
				const bucket = docked.get(player.position);
				if (bucket) {
					bucket.push(player);
				} else {
					docked.set(player.position, [player]);
				}
			}
		}
		return { docked, flying };
	});

	/** Ring index → live ownership state (owner player, tier, mortgage, current rent). */
	const economy = $derived.by(() => {
		const state = game.state;
		const tiles = new SvelteMap<
			number,
			{
				player: Player;
				mortgaged: boolean;
				outposts: number;
				rent: number;
			}
		>();
		if (state) {
			for (const [key, owned] of Object.entries(state.ownership)) {
				const player = state.players[owned.ownerId];
				if (player) {
					tiles.set(Number(key), {
						player,
						mortgaged: owned.mortgaged,
						outposts: owned.outposts,
						rent: computeRent(state.ownership, Number(key), state.round),
					});
				}
			}
		}
		return tiles;
	});
</script>

<div
	bind:this={container}
	class="board-root"
	class:enhanced={graphics.effective === 'enhanced'}
	style:--cols={geometry.cols}
	style:--rows={geometry.rows}
	data-testid="board"
	data-graphics={graphics.effective}
	data-settled={game.choreo.settled}
	data-cols={geometry.cols}
	data-rows={geometry.rows}
>
	{#each SPACES as space (space.index)}
		{@const placement = cellFor(space.index, geometry.cols, geometry.rows)}
		<div class="cell" style:grid-column={placement.col} style:grid-row={placement.row}>
			<Tile
				{space}
				ships={fleet.docked.get(space.index) ?? []}
				flightShip={fleet.flying.get(space.index) ?? null}
				trail={game.choreo.trailTile === space.index}
				portalPulse={game.choreo.warp !== null
					&& (game.choreo.warp.from === space.index || game.choreo.warp.to === space.index)}
				captureFlare={game.choreo.captureFlare && space.index === BLACK_HOLE_INDEX}
				grantPulse={game.choreo.grantFlash && space.index === EARTH_INDEX}
				enhanced={graphics.effective === 'enhanced'}
				owner={economy.get(space.index) ?? null}
			/>
		</div>
	{/each}

	<div
		class="void @container"
		style:grid-column="2 / span {voidArea.colSpan}"
		style:grid-row="2 / span {voidArea.rowSpan}"
		data-testid="center-void"
	>
		{@render children()}
	</div>

	{#if warpStreak}
		<div
			class="warp-streak"
			data-testid="warp-streak"
			aria-hidden="true"
			style:left="{warpStreak.left}px"
			style:top="{warpStreak.top}px"
			style:width="{warpStreak.length}px"
			style:--streak-angle="{warpStreak.angle}rad"
			style:--streak-ms="{warpStreak.durationMs}ms"
		></div>
	{/if}
</div>

<style>
	.board-root {
		position: relative;
		display: grid;
		grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
		grid-template-rows: repeat(var(--rows), minmax(0, 1fr));
		gap: clamp(2px, 0.35vmin, 5px);
		width: 100%;
		height: 100%;
		padding: clamp(3px, 0.6vmin, 8px);
		border-radius: calc(var(--radius) + 6px);
		border: 1px solid var(--border-strong);
		background:
			radial-gradient(120% 120% at 50% 0%, rgba(75, 225, 255, 0.04), transparent 55%),
			linear-gradient(180deg, #0b1220, var(--card));
		box-shadow:
			inset 0 1px 0 rgba(233, 238, 251, 0.07),
			inset 0 0 40px rgba(0, 0, 0, 0.5),
			0 10px 30px rgba(0, 0, 0, 0.55);
		overflow: hidden;
	}

	.cell {
		min-width: 0;
		min-height: 0;
	}

	.void {
		position: relative;
		/* QA-8: the center void (Command Deck) stacks ABOVE the warp streak
		   (z-index 5) so the violet-cyan beam never paints across the deck panel
		   or its controls during the wormhole beat; tiles/tile-fx stay at z ≤ 3
		   beneath both. */
		z-index: 6;
		display: flex;
		align-items: center;
		justify-content: center;
		min-width: 0;
		min-height: 0;
		border-radius: var(--radius);
		/* Reserved center region: the HUD lives here, never over tiles. */
		background:
			radial-gradient(80% 80% at 50% 40%, rgba(17, 27, 47, 0.5), transparent 75%);
	}

	/* M5 Enhanced Visuals: the console deck goes translucent so the parallax
	   starfield reads through the grid gaps, and wide desktops (fine pointers
	   only) get a gentle flight-deck stage tilt. Narrow/coarse viewports stay
	   flat so tile typography stays crisp and hit-testing exact (§8). */
	.board-root.enhanced {
		background:
			radial-gradient(120% 120% at 50% 0%, rgba(75, 225, 255, 0.05), transparent 55%),
			linear-gradient(180deg, rgba(11, 18, 32, 0.5), rgba(10, 16, 29, 0.68));
		box-shadow:
			inset 0 1px 0 rgba(233, 238, 251, 0.07),
			inset 0 0 60px rgba(0, 0, 0, 0.4),
			0 18px 44px rgba(0, 0, 0, 0.6);
	}

	/* M5 REV-1: warp streak bar — grows from the origin portal toward the
	   destination for the streak beat, with a bright leading head. Pure CSS;
	   the anchor/angle/length come from the pure streakGeometry() helper. */
	.warp-streak {
		position: absolute;
		height: 3px;
		margin-top: -1.5px;
		transform-origin: 0 50%;
		pointer-events: none;
		border-radius: 999px;
		background: linear-gradient(90deg, rgba(143, 123, 255, 0.95), rgba(75, 225, 255, 0.95));
		box-shadow:
			0 0 10px rgba(143, 123, 255, 0.85),
			0 0 26px rgba(75, 225, 255, 0.45);
		animation: warp-streak-sweep var(--streak-ms, 380ms) ease-out both;
		z-index: 5;
	}

	.warp-streak::after {
		content: "";
		position: absolute;
		inset: 0;
		border-radius: inherit;
		background: linear-gradient(90deg, transparent 68%, rgba(240, 248, 255, 0.95));
	}

	.board-root.enhanced .warp-streak {
		height: 4px;
		margin-top: -2px;
		box-shadow:
			0 0 14px rgba(143, 123, 255, 0.95),
			0 0 38px rgba(75, 225, 255, 0.6);
	}

	@keyframes warp-streak-sweep {
		0% {
			opacity: 0;
			transform: rotate(var(--streak-angle)) scaleX(0.12);
		}
		30% {
			opacity: 1;
		}
		78% {
			opacity: 1;
		}
		100% {
			opacity: 0;
			transform: rotate(var(--streak-angle)) scaleX(1);
		}
	}

	@media (min-width: 901px) and (pointer: fine) {
		.board-root.enhanced {
			transform: perspective(1500px) rotateX(5deg);
			transform-origin: 50% 62%;
		}
	}
</style>