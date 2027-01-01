<script lang="ts">
	import type { Player, Space } from "$lib/engine/types.js";
	import Tile from "./Tile.svelte";

	let {
		spaces,
		players,
		displayPositions,
		flyingPlayerId = -1,
		earthPulse = false,
		warpIndex = -1,
		captureIndex = -1,
	}: {
		spaces: readonly Space[];
		players: readonly Player[];
		displayPositions: readonly number[];
		flyingPlayerId?: number;
		earthPulse?: boolean;
		warpIndex?: number;
		captureIndex?: number;
	} = $props();

	function shipsAt(index: number): Player[] {
		return players
			.filter((_, i) => displayPositions[i] === index)
			.map((p) => ({ ...p, position: index }));
	}
</script>

<div class="board" role="group" aria-label="28-sector orbital ring">
	{#each spaces as space (space.index)}
		<Tile
			{space}
			ships={shipsAt(space.index)}
			{flyingPlayerId}
			{earthPulse}
			warpActive={warpIndex === space.index}
			captureActive={captureIndex === space.index}
		/>
	{/each}
</div>

<style>
	.board {
		display: grid;
		grid-template-columns: repeat(8, minmax(0, 1fr));
		grid-template-rows: repeat(8, minmax(0, 1fr));
		width: 100%;
		height: 100%;
		gap: 3px;
		padding: 6px;
		background: var(--card);
		border: 1px solid var(--border-strong);
		box-shadow: inset 0 1px 0 rgb(233 238 251 / 0.08), 0 18px 40px rgb(0 0 0 / 0.6);
	}
	/* Narrow viewports: reclaim a few px per tile for name/readout text. */
	@media (max-width: 560px) {
		.board {
			gap: 2px;
			padding: 3px;
		}
	}
</style>
