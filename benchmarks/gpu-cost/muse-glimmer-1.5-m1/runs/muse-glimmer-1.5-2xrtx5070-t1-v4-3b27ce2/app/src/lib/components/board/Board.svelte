<script lang="ts">
	import type { Snippet } from "svelte";
	import { BOARD } from "$lib/engine/board";
	import { positionForIndex } from "$lib/board/geometry";
	import type { GameState } from "$lib/engine/types";
	import Tile from "./Tile.svelte";

	let {
		game,
		displayPositions,
		settled = true,
		children,
	}: {
		game: GameState;
		displayPositions: number[];
		settled?: boolean;
		children?: Snippet;
	} = $props();

	const playersByTile = (index: number) =>
		game.players.filter((p) => displayPositions[p.id] === index);
</script>

<!--
	Structure invariant: the ring and the Command Deck are siblings, never
	co-mixed in one grid. On wide screens the ring fills the board and the
	deck sits in the reserved 6x6 interior (1-tile inset, so it can never
	cover a perimeter tile). On narrow screens the board becomes a flex
	column: a compact square ring, then the deck docked below it in its own
	reserved region. Tiles therefore never auto-flow around the deck and
	the deck never overlaps a tile at any viewport.
-->
<div
	class="board"
	data-settled={settled}
	role="region"
	aria-label="Star chart board, 28 sectors"
>
	<div class="ring">
		{#each BOARD as space (space.index)}
			{@const pos = positionForIndex(space.index)}
			<Tile
				{space}
				playersHere={playersByTile(space.index)}
				{displayPositions}
				currentPlayerIndex={game.currentPlayerIndex}
				flying={!settled}
				cellStyle="grid-column: {pos.col}; grid-row: {pos.row}"
			/>
		{/each}
	</div>
	<div class="interior">
		{@render children?.()}
	</div>
</div>

<style>
	.board {
		position: relative;
		width: 100%;
		height: 100%;
		min-height: 0;
		background: var(--card);
		border: 1px solid var(--border-strong);
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08);
	}
	.ring {
		display: grid;
		grid-template-columns: repeat(8, 1fr);
		grid-template-rows: repeat(8, 1fr);
		gap: 2px;
		width: 100%;
		height: 100%;
		min-height: 0;
	}
	.ring > :global(.tile) {
		min-width: 0;
		min-height: 0;
	}
	.interior {
		position: absolute;
		inset: 12.5%;
		display: flex;
		align-items: center;
		justify-content: center;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
		padding: clamp(0.25rem, 1vw, 0.75rem);
	}
	/* Narrow screens: the 8-column ring leaves ~43px tiles whose names
	   break mid-word, so the ring reflows to a 4-column grid (7 rows, ~95px
	   tiles) in reading order, with the Command Deck docked below in a flex
	   row of its own. The deck scrolls internally if needed; the ring and
	   the board never scroll, so all 28 tiles stay in the viewport. */
	@media (max-width: 480px) {
		.board {
			display: flex;
			flex-direction: column;
		}
		.ring {
			flex: 0 0 auto;
			width: 100%;
			height: 56dvh;
			grid-template-columns: repeat(4, 1fr);
			grid-template-rows: repeat(7, 1fr);
		}
		.ring > :global(.tile) {
			grid-column: auto !important;
			grid-row: auto !important;
		}
		.interior {
			position: relative;
			inset: auto;
			flex: 1 1 auto;
			min-height: 0;
			padding: 0.25rem;
		}
	}
</style>
