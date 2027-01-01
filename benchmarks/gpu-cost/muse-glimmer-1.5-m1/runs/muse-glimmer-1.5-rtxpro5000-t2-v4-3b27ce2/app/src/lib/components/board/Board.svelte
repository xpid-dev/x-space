<script lang="ts">
	import { BOARD } from "$lib/engine/board";
	import type { Player } from "$lib/engine/types";
	import type { Snippet } from "svelte";
	import Tile from "./Tile.svelte";

	let {
		players,
		displayPositions,
		cols,
		rows,
		compact = false,
		deck,
	}: {
		players: Player[];
		displayPositions: Record<number, number>;
		cols: number;
		rows: number;
		compact?: boolean;
		deck: Snippet;
	} = $props();

	/** Ring traversal: 0 at bottom-right, west along the bottom, north up the left,
	 * east along the top, then south down the right side. */
	function cellFor(index: number): { row: number; col: number } {
		const w = cols;
		const h = rows;
		if (index < w) return { row: h - 1, col: w - 1 - index };
		const leftIdx = index - w;
		if (leftIdx < h - 1) return { row: h - 2 - leftIdx, col: 0 };
		const topIdx = leftIdx - (h - 1);
		if (topIdx < w - 1) return { row: 0, col: 1 + topIdx };
		return { row: 1 + (topIdx - (w - 1)), col: w - 1 };
	}

	function playersAt(spaceIndex: number): Player[] {
		return players.filter((p) => displayPositions[p.id] === spaceIndex);
	}
</script>

<div
	class="board"
	role="region"
	aria-label="28-space tactical board"
	style="grid-template-columns: repeat({cols}, minmax(0, 1fr)); grid-template-rows: repeat({rows}, minmax(0, 1fr));"
>
	{#each BOARD as space (space.index)}
		{@const cell = cellFor(space.index)}
		<div style="grid-row: {cell.row + 1}; grid-column: {cell.col + 1};">
			<Tile {space} players={playersAt(space.index)} {compact} />
		</div>
	{/each}
	{#if !compact}
		<div class="center-void" style="grid-row: 2 / {rows}; grid-column: 2 / {cols};">
			{@render deck()}
		</div>
	{/if}
</div>

<style>
	.board {
		display: grid;
		gap: 4px;
		width: 100%;
		height: 100%;
		min-height: 0;
		padding: 6px;
		background: var(--card);
		border: 1px solid var(--border-strong);
		border-radius: 10px;
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08), 0 8px 28px rgba(0, 0, 0, 0.6);
	}
	.board > div { min-width: 0; min-height: 0; display: flex; }
	.board > div :global(.tile) { flex: 1; }
	.center-void { display: flex; min-width: 0; min-height: 0; }
	.center-void > :global(*) { flex: 1; min-width: 0; min-height: 0; }
</style>
