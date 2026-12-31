<script lang="ts">
	import { SvelteMap } from 'svelte/reactivity';
	import { gameUi } from '$lib/stores/game.svelte';
	import { BOARD } from '$lib/engine/board';
	import type { Player } from '$lib/engine/types';
	import CommandDeck from '$lib/components/hud/CommandDeck.svelte';
	import FlightLayer from './FlightLayer.svelte';
	import Tile from './Tile.svelte';
	import { ringToCell } from './geometry';

	let container = $state<HTMLDivElement | null>(null);

	const geometry = $derived(gameUi.geometry);
	const compact = $derived(gameUi.viewport.width / geometry.cols < 96);
	const activeId = $derived(gameUi.activePlayer?.id ?? null);

	/** Ring index → docked players (the flying ship is carried by the overlay). */
	const dockedBy = $derived.by(() => {
		const map = new SvelteMap<number, Player[]>();
		const game = gameUi.game;
		if (!game) return map;
		for (const player of game.players) {
			if (player.id === gameUi.hiddenDockedId) continue;
			const bucket = map.get(player.position);
			if (bucket) bucket.push(player);
			else map.set(player.position, [player]);
		}
		return map;
	});

	function fxFor(space: number) {
		const fx = gameUi.tileFx;
		return fx && fx.space === space ? fx : null;
	}

	// Track the board container so geometry adapts to the viewport (view-layer concern).
	$effect(() => {
		const el = container;
		if (!el) return;
		const observer = new ResizeObserver((entries) => {
			const entry = entries[0];
			if (!entry) return;
			gameUi.setViewport(
				Math.max(1, Math.round(entry.contentRect.width)),
				Math.max(1, Math.round(entry.contentRect.height))
			);
		});
		observer.observe(el);
		return () => observer.disconnect();
	});
</script>

<div
	bind:this={container}
	class="board-root orbital-void"
	data-testid="board"
	data-geometry="{geometry.cols}x{geometry.rows}"
>
	<div
		class="board-grid"
		style="grid-template-columns: repeat({geometry.cols}, minmax(0, 1fr)); grid-template-rows: repeat({geometry.rows}, minmax(0, 1fr));"
	>
		{#each BOARD as space (space.index)}
			{@const cell = ringToCell(space.index, geometry)}
			<Tile
				{space}
				row={cell.row}
				col={cell.col}
				docked={dockedBy.get(space.index) ?? []}
				{compact}
				{activeId}
				fx={fxFor(space.index)}
			/>
		{/each}

		<div
			class="hud-void"
			style="grid-row: 2 / span {geometry.rows - 2}; grid-column: 2 / span {geometry.cols - 2};"
			data-testid="hud-void"
		>
			<CommandDeck />
		</div>

		<div class="flight-layer" style="grid-area: 1 / 1 / -1 / -1;" aria-hidden="true">
			<FlightLayer />
		</div>
	</div>
</div>

<style>
	.board-root {
		height: 100%;
		width: 100%;
		padding: clamp(4px, 0.8vmin, 10px);
		overflow: hidden;
	}
	.board-grid {
		display: grid;
		gap: 0;
		height: 100%;
		width: 100%;
		position: relative;
	}
	.hud-void {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		min-width: 0;
		min-height: 0;
		padding: clamp(4px, 1vmin, 14px);
	}
	.flight-layer {
		position: relative;
		pointer-events: none;
		z-index: 20;
	}
</style>