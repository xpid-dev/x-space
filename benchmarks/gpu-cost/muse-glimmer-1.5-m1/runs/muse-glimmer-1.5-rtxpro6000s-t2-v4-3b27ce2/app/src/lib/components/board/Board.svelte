<script lang="ts">
	import { BOARD } from '$lib/engine/board.js';
	import type { Snippet } from 'svelte';
	import type { GameState } from '$lib/engine/types.js';
	import { ringToGrid } from './geometry.js';
	import Tile, { type Occupant } from './Tile.svelte';

	let {
		game,
		displayPositions,
		animating,
		hoppingPlayerId,
		deck,
	}: {
		game: GameState;
		/** Display positions (choreography) keyed by player index — may lag settled state. */
		displayPositions: readonly number[];
		animating: boolean;
		hoppingPlayerId: string | null;
		deck: Snippet<[GameState]>;
	} = $props();

	const active = $derived(game.players[game.currentPlayerIndex]);

	function occupantsFor(spaceIndex: number): Occupant[] {
		const out: Occupant[] = [];
		game.players.forEach((player, i) => {
			if (displayPositions[i] === spaceIndex) out.push({ player, playerIndex: i });
		});
		return out;
	}
</script>

<div
	class="board-grid"
	data-testid="board"
	data-settled={!animating}
	role="group"
	aria-label="Space Monopoly board, 28 spaces"
>
	{#each BOARD as space (space.index)}
		{@const cell = ringToGrid(space.index)}
		<Tile
			{space}
			row={cell.row}
			col={cell.col}
			occupants={occupantsFor(space.index)}
			activePlayerId={active?.id ?? ''}
			{hoppingPlayerId}
		/>
	{/each}
	{@render deck(game)}
</div>

<style>
	.board-grid {
		display: grid;
		grid-template-columns: repeat(8, 1fr);
		grid-template-rows: repeat(8, 1fr);
		width: 100%;
		height: 100%;
		min-height: 0;
		gap: 2px;
		background: var(--border);
		border: 1px solid var(--border-strong);
		box-shadow: 0 12px 40px rgba(0, 0, 0, 0.65), inset 0 1px 0 rgba(233, 238, 251, 0.08);
	}
</style>
