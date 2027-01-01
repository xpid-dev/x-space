<script lang="ts">
	import type { Snippet } from 'svelte';
	import { BOARD } from '$lib/engine/board';
	import type { Player } from '$lib/engine/types';
	import Tile from './Tile.svelte';
	import { chooseGrid, interiorSpan, tilePosition, type GridSize } from './boardLayout';

	let {
		players,
		displayPositions,
		highlightIndex = -1,
		warpIndex = -1,
		deck,
	}: {
		players: Player[];
		displayPositions: number[];
		highlightIndex?: number;
		warpIndex?: number;
		deck: Snippet;
	} = $props();

	let container: HTMLDivElement | undefined = $state();
	let grid: GridSize = $state({ cols: 10, rows: 6 });

	$effect(() => {
		if (!container) return;
		const update = () => {
			if (!container) return;
			grid = chooseGrid(container.clientWidth, container.clientHeight);
		};
		update();
		const observer = new ResizeObserver(update);
		observer.observe(container);
		return () => observer.disconnect();
	});

	const span = $derived(interiorSpan(grid));

	function shipsAt(index: number): Player[] {
		return players.filter((p) => displayPositions[p.id] === index);
	}
</script>

<div
	bind:this={container}
	class="grid h-full min-h-0 w-full gap-1"
	style="grid-template-columns: repeat({grid.cols}, minmax(0, 1fr)); grid-template-rows: repeat({grid.rows}, minmax(0, 1fr));"
	aria-label="Star chart board"
>
	{#each BOARD as space (space.index)}
		{@const pos = tilePosition(space.index, grid.cols, grid.rows)}
		<div
			class="h-full min-h-0 min-w-0 w-full"
			style="grid-column: {pos.col + 1}; grid-row: {pos.row + 1};"
		>
			<Tile
				{space}
				ships={shipsAt(space.index)}
				highlighted={space.index === highlightIndex}
				wormholeActive={space.index === warpIndex}
			/>
		</div>
	{/each}
	<div
		class="h-full min-h-0 min-w-0 w-full p-0.5"
		style="grid-column: {span.colStart} / span {span.colSpan}; grid-row: {span.rowStart} / span {span.rowSpan};"
	>
		{@render deck()}
	</div>
</div>
