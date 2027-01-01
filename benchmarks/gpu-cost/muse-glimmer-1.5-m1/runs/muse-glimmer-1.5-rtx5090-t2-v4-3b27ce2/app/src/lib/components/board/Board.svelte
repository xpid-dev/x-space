<script lang="ts">
	import { SPACES } from '$lib/engine/board';
	import type { GameState } from '$lib/engine/types';
	import type { Snippet } from 'svelte';
	import Tile from './Tile.svelte';
	import { chooseDims, ringPlacement, type GridDims } from './geometry';

	let {
		game,
		displayPositions,
		settled,
		flyingPlayerId,
		hud,
	}: {
		game: GameState;
		displayPositions: number[];
		settled: boolean;
		flyingPlayerId: number | null;
		hud: Snippet;
	} = $props();

	let container: HTMLDivElement | undefined = $state();
	let dims: GridDims = $state({ cols: 8, rows: 8 });

	$effect(() => {
		if (!container) return;
		const update = () => {
			if (container) dims = chooseDims(container.clientWidth, container.clientHeight);
		};
		update();
		const observer = new ResizeObserver(update);
		observer.observe(container);
		return () => observer.disconnect();
	});

	const placement = $derived(ringPlacement(dims.cols, dims.rows));
	const activePlayer = $derived(game.players[game.currentPlayerIndex]);

	function occupantsFor(index: number) {
		return game.players
			.filter((p) => displayPositions[p.id] === index)
			.map((player) => ({
				player,
				settled,
				flying: flyingPlayerId === player.id,
			}));
	}
</script>

<div bind:this={container} class="h-full w-full min-h-0 overflow-hidden">
	<div
		class="grid h-full w-full gap-1"
		style="grid-template-columns: repeat({dims.cols}, minmax(0, 1fr)); grid-template-rows: repeat({dims.rows}, minmax(0, 1fr));"
	>
		{#each placement as cell, index (index)}
			<div style="grid-column: {cell.col + 1}; grid-row: {cell.row + 1};" class="min-h-0 min-w-0">
				<Tile
					space={SPACES[index] as (typeof SPACES)[number]}
					occupants={occupantsFor(index)}
					active={!!activePlayer && displayPositions[activePlayer.id] === index}
				/>
			</div>
		{/each}
		<div
			class="min-h-0 min-w-0 p-1.5"
			style="grid-column: 2 / {dims.cols}; grid-row: 2 / {dims.rows};"
		>
			{@render hud()}
		</div>
	</div>
</div>
