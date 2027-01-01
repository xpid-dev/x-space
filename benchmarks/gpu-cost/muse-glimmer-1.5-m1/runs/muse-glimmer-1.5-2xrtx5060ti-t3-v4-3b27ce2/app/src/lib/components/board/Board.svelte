<script lang="ts">
	import { BOARD } from "$lib/engine/board.js";
	import type { GameState } from "$lib/engine/types.js";
	import { gridPosition } from "$lib/boardGeometry.js";
	import type { Snippet } from "svelte";
	import Tile from "./Tile.svelte";

	interface Props {
		state: GameState;
		visualPositions: Record<number, number>;
		hoppingPlayerId: number | null;
		tileEffects: Record<number, "warp" | "black-hole" | "earth">;
		deck: Snippet;
	}
	let { state, visualPositions, hoppingPlayerId, tileEffects, deck }: Props = $props();

	const activePlayer = $derived(state.players[state.currentPlayerIndex]);
</script>

<div class="board-frame">
	<div class="board-grid" role="group" aria-label="28-space orbital ring">
		{#each BOARD as space (space.index)}
			<Tile
				col={gridPosition(space.index).col}
				row={gridPosition(space.index).row}
				{space}
				playersHere={state.players}
				{visualPositions}
				activePlayerId={activePlayer?.id ?? -1}
				{hoppingPlayerId}
				effect={tileEffects[space.index] ?? null}
			/>
		{/each}
		<div class="deck-cell">{@render deck()}</div>
	</div>
</div>

<style>
	.board-frame {
		height: 100%;
		min-height: 0;
		padding: clamp(6px, 1vw, 14px);
		background:
			radial-gradient(circle at 20% 15%, rgba(75, 225, 255, 0.07), transparent 40%),
			radial-gradient(circle at 85% 85%, rgba(143, 123, 255, 0.08), transparent 45%),
			var(--card);
		border: 1px solid var(--border-strong);
		border-radius: 12px;
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08), 0 18px 40px rgba(0, 0, 0, 0.65);
	}
	.board-grid {
		display: grid;
		grid-template-columns: repeat(8, 1fr);
		grid-template-rows: repeat(8, 1fr);
		gap: clamp(4px, 0.7vw, 8px);
		height: 100%;
		min-height: 0;
	}
	.deck-cell {
		grid-column: 2 / 8;
		grid-row: 2 / 8;
		min-height: 0;
		min-width: 0;
		display: flex;
	}
	.deck-cell :global(*) {
		min-height: 0;
	}
</style>
