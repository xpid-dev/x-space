<script lang="ts">
	import type { Snippet } from 'svelte';
	import { SPACES } from '$lib/engine/board';
	import type { Player } from '$lib/engine/types';
	import { layoutForAspect, type BoardLayout } from './geometry';
	import Tile from './Tile.svelte';

	interface Props {
		players: Player[];
		displayPosition: (player: Player) => number;
		settled: boolean;
		currentPlayerId: number;
		children: Snippet;
	}
	const { players, displayPosition, settled, currentPlayerId, children }: Props = $props();

	let boardEl = $state<HTMLDivElement | null>(null);
	let layout = $state<BoardLayout>(layoutForAspect(1.6));

	$effect(() => {
		if (!boardEl) return;
		const update = () => {
			const rect = boardEl?.getBoundingClientRect();
			if (rect && rect.width > 0 && rect.height > 0) layout = layoutForAspect(rect.width / rect.height);
		};
		update();
		const observer = new ResizeObserver(update);
		observer.observe(boardEl);
		return () => observer.disconnect();
	});

	function occupantsAt(index: number): Player[] {
		return players.filter((p) => displayPosition(p) === index);
	}
</script>

<div
	bind:this={boardEl}
	class="board"
	aria-label="Space Monopoly board"
	style="grid-template-columns: repeat({layout.cols}, 1fr); grid-template-rows: repeat({layout.rows}, 1fr)"
>
	{#each SPACES as space, i (space.index)}
		<Tile
			{space}
			col={layout.cells[i]?.col ?? 0}
			row={layout.cells[i]?.row ?? 0}
			occupants={occupantsAt(space.index)}
			{displayPosition}
			{settled}
			{currentPlayerId}
		/>
	{/each}
	<div
		class="board__deck"
		style="grid-column: 2 / {layout.cols}; grid-row: 2 / {layout.rows}"
	>
		{@render children()}
	</div>
</div>

<style>
	.board {
		position: relative; display: grid; width: 100%; height: 100%; min-height: 0;
		gap: 4px; padding: 4px;
		background: linear-gradient(155deg, #0e1628, var(--card) 55%, #081020);
		border: 1px solid var(--border-strong); border-radius: 10px;
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08), 0 10px 30px rgba(0, 0, 0, 0.6);
	}
	.board__deck { min-width: 0; min-height: 0; display: flex; }
</style>
