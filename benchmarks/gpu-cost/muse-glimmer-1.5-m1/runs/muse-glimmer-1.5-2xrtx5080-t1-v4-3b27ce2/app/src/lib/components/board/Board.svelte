<script lang="ts">
	import { SPACES } from "$lib/engine/board";
	import type { Player } from "$lib/engine/types";
	import type { Snippet } from "svelte";
	import Tile from "./Tile.svelte";
	import { CENTER_SPAN, tilePlacement } from "./ring";

	let {
		players,
		activePlayerId,
		settled = true,
		animating = false,
		center,
	}: {
		players: Player[];
		activePlayerId: number;
		settled?: boolean;
		animating?: boolean;
		center?: Snippet;
	} = $props();
</script>

<section class="board" data-settled={String(settled)} aria-label="28-sector orbital ring">
	{#each SPACES as space (space.index)}
		{@const place = tilePlacement(space.index)}
		<div style="--gc: {place.col}; --gr: {place.row}; display: contents">
			<Tile
				{space}
				occupants={players.filter((p) => p.position === space.index)}
				{activePlayerId}
				hopping={animating}
			/>
		</div>
	{/each}
	{#if center}
		<div
			class="center-void"
			style="grid-column: {CENTER_SPAN.colStart} / span {CENTER_SPAN.colSpan}; grid-row: {CENTER_SPAN.rowStart} / span {CENTER_SPAN.rowSpan}"
		>
			{@render center()}
		</div>
	{/if}
</section>

<style>
	.board {
		display: grid;
		grid-template-columns: repeat(8, 1fr);
		grid-template-rows: repeat(8, 1fr);
		gap: 3px;
		width: 100%;
		height: 100%;
		min-height: 0;
	}
	.center-void {
		min-width: 0;
		min-height: 0;
		display: flex;
		padding: clamp(6px, 1vw, 12px);
	}
	.center-void :global(> *) {
		flex: 1 1 auto;
		min-width: 0;
	}
</style>
