<script lang="ts">
	import { BOARD } from "$lib/engine/board";
	import { store } from "$lib/stores/game.svelte";
	import CommandDeck from "$lib/components/hud/CommandDeck.svelte";
	import Tile from "./Tile.svelte";

	/** Clockwise ring from bottom-right (Earth). Corners land at 0/7/14/21. */
	function cellFor(index: number): { row: number; col: number } {
		if (index < 8) return { row: 7, col: 7 - index };
		if (index < 15) return { row: 14 - index, col: 0 };
		if (index < 22) return { row: 0, col: index - 14 };
		return { row: index - 21, col: 7 };
	}

	function occupantsFor(index: number) {
		if (!store.state) return [];
		return store.state.players.filter((p) => store.displayPositions[p.id] === index);
	}
</script>

<div class="board-frame">
	<div class="board" role="group" aria-label="Orbital star chart — 28 sectors">
		{#each BOARD as space, index (index)}
			<div class="board__cell" style="grid-row: {cellFor(index).row + 1}; grid-column: {cellFor(index).col + 1}">
				<Tile
					{space}
					{index}
					occupants={occupantsFor(index)}
					activePlayerId={store.state?.currentPlayerIndex ?? 0}
					fx={store.fxTile === index}
				/>
			</div>
		{/each}
		<div class="board__center">
			<CommandDeck />
		</div>
	</div>
</div>

<style>
	.board-frame {
		/* Fixed to the viewport: fills exactly, no scroll, no dvh reflow. */
		position: fixed;
		inset: 0;
		padding: clamp(6px, 1.2vmin, 14px);
		background:
			radial-gradient(ellipse 90% 70% at 50% 40%, rgba(143, 123, 255, 0.08), transparent 60%),
			radial-gradient(ellipse 60% 50% at 80% 10%, rgba(75, 225, 255, 0.05), transparent 55%),
			var(--background);
	}
	.board {
		display: grid;
		grid-template-columns: repeat(8, minmax(0, 1fr));
		grid-template-rows: repeat(8, minmax(0, 1fr));
		gap: clamp(4px, 0.8vmin, 8px);
		height: 100%;
		width: 100%;
		max-width: 100%;
	}
	.board__cell {
		min-width: 0;
		min-height: 0;
		height: 100%;
	}
	.board__center {
		grid-row: 2 / 8;
		grid-column: 2 / 8;
		min-width: 0;
		min-height: 0;
		height: 100%;
	}
</style>
