<script lang="ts">
	import { BOARD } from "$lib/engine/board";
	import type { GameState, Player } from "$lib/engine/types";
	import type { Snippet } from "svelte";
	import { ringPosition } from "./geometry";
	import Tile from "./Tile.svelte";

	interface Props {
		game: GameState;
		visualPositions: Record<string, number>;
		flyingPlayerId: string | null;
		warpFlashIndex: number | null;
		captureFlashIndex: number | null;
		arrivalIndex: number | null;
		hud: Snippet;
	}

	let { game, visualPositions, flyingPlayerId, warpFlashIndex, captureFlashIndex, arrivalIndex, hud }: Props = $props();

	const activePlayer = $derived(game.players[game.currentPlayerIndex]);

	function occupantsAt(index: number): Player[] {
		return game.players.filter((p) => (visualPositions[p.id] ?? p.position) === index);
	}
</script>

<div
	class="board-grid grid h-full min-h-0 flex-1 gap-0.5 p-0.5 sm:gap-1.5 sm:p-2"
	style="grid-template-columns:repeat(8,1fr);grid-template-rows:repeat(8,1fr)"
	role="region"
	aria-label="Star chart board, 28 sectors"
>
	{#each BOARD as space (space.index)}
		{@const cell = ringPosition(space.index)}
		<Tile
			col={cell.col}
			row={cell.row}
			{space}
			occupants={occupantsAt(space.index)}
			activePlayerId={activePlayer?.id ?? null}
			{flyingPlayerId}
			warpFlash={warpFlashIndex === space.index}
			captureFlash={captureFlashIndex === space.index}
			arrival={arrivalIndex === space.index}
		/>
	{/each}
	<div class="min-h-0 min-w-0 overflow-hidden" style="grid-column:2 / span 6;grid-row:2 / span 6">
		{@render hud()}
	</div>
</div>

<style>
	.board-grid {
		background:
			radial-gradient(circle at 50% 50%, rgba(75, 225, 255, 0.04), transparent 60%),
			var(--card);
		border: 1px solid var(--border-strong);
		box-shadow:
			inset 0 1px 0 rgba(233, 238, 251, 0.08),
			0 24px 48px rgba(0, 0, 0, 0.65);
	}
</style>
