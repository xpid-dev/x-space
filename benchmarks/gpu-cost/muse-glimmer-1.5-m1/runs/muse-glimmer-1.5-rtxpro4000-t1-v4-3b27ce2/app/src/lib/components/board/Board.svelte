<script lang="ts">
	import { BOARD } from '$lib/engine/board';
	import type { Player } from '$lib/engine/types';
	import Tile from './Tile.svelte';

	let { players, displayPositions, activePlayerId, hoppingPlayerId }: {
		players: Player[];
		/** Animated token positions keyed by player id (settled engine position when idle). */
		displayPositions: Record<number, number>;
		activePlayerId: number;
		hoppingPlayerId?: number;
	} = $props();

	function occupantsAt(index: number): Player[] {
		return players.filter((p) => displayPositions[p.id] === index);
	}
</script>

<div class="board" role="group" aria-label="28-space orbital board">
	{#each BOARD as space (space.index)}
		<Tile {space} occupants={occupantsAt(space.index)} {activePlayerId} {hoppingPlayerId} />
	{/each}
</div>

<style>
	.board {
		display: grid;
		grid-template-columns: repeat(8, minmax(0, 1fr));
		grid-template-rows: repeat(8, minmax(0, 1fr));
		gap: 3px;
		width: 100%;
		height: 100%;
		min-height: 0;
	}
	@media (max-width: 767px) {
		/* ~82px rows: tall enough for ribbon + name + readout + a 2x2 dock
		   with discernible tokens without clipping; the stage scrolls to the
		   Command Deck below. */
		.board { height: min(680px, 80dvh); flex: none; }
	}
</style>
