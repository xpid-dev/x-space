<script lang="ts">
	import { BOARD } from '$lib/engine/board';
	import type { GameState } from '$lib/engine/types';
	import { dimsForAspect, positionFor } from './layout';
	import Tile from './Tile.svelte';
	import type { Snippet } from 'svelte';

	let {
		game,
		displayPositions,
		settled,
		fx,
		children,
	}: {
		game: GameState;
		displayPositions: number[];
		settled: boolean;
		fx: { space: number; kind: 'warp' | 'capture' } | null;
		children: Snippet;
	} = $props();

	let container: HTMLDivElement | undefined = $state();
	let dims = $state({ cols: 8, rows: 8 });

	$effect(() => {
		if (!container) return;
		const update = () => {
			const rect = container?.getBoundingClientRect();
			if (rect) dims = dimsForAspect(rect.width, rect.height);
		};
		update();
		const observer = new ResizeObserver(update);
		observer.observe(container);
		return () => observer.disconnect();
	});

	const activePlayer = $derived(game.players[game.currentPlayerIndex]);
</script>

<div
	bind:this={container}
	data-choreography={settled ? 'settled' : 'animating'}
	class="grid h-dvh min-h-0 w-full overflow-hidden bg-background"
	style="grid-template-columns: repeat({dims.cols}, minmax(0, 1fr)); grid-template-rows: repeat({dims.rows}, minmax(0, 1fr));"
>
	{#each BOARD as space (space.index)}
		{@const cell = positionFor(space.index, dims)}
		<Tile
			{space}
			row={cell.row}
			col={cell.col}
			tokens={game.players.filter((p) => displayPositions[p.id] === space.index)}
			activePlayerId={activePlayer?.id ?? -1}
			fx={fx?.space === space.index ? fx.kind : null}
		/>
	{/each}
	<div
		class="flex min-h-0 min-w-0 overflow-hidden border border-border bg-[var(--card)] p-2 sm:p-3"
		style="grid-row: 2 / {dims.rows}; grid-column: 2 / {dims.cols};"
	>
		{@render children()}
	</div>
</div>
