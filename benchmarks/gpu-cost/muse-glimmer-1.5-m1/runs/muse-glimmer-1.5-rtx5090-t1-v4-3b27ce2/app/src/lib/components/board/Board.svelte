<script lang="ts">
	import { SPACES } from '$lib/engine/board';
	import type { Player } from '$lib/engine/types';
	import type { Snippet } from 'svelte';
	import BoardTile from './BoardTile.svelte';

	let {
		players,
		visualPositions,
		activePlayerId,
		hoppingPlayerId = -1,
		warpFlashTiles = [],
		captureFlashTiles = [],
		hud,
	}: {
		players: Player[];
		visualPositions: Record<number, number>;
		activePlayerId: number;
		hoppingPlayerId?: number;
		warpFlashTiles?: number[];
		captureFlashTiles?: number[];
		hud: Snippet;
	} = $props();

	/**
	 * Ring index -> grid cell (row, col), clockwise from bottom-right.
	 * Perimeter identity requires cols + rows = 16 (2*cols + 2*rows - 4 = 28),
	 * so desktop uses 8x8 and portrait screens use 7x9 with taller cells.
	 * The center void hosts the Command Deck on desktop; on small screens
	 * the HUD docks below the board instead.
	 */
	function cellFor(index: number, cols: number, rows: number): { row: number; col: number } {
		if (index < cols) return { row: rows - 1, col: cols - 1 - index }; // bottom, right -> left
		if (index < cols + rows - 2) return { row: rows - 2 - (index - cols), col: 0 }; // left
		if (index < 2 * cols + rows - 2) return { row: 0, col: index - (cols + rows - 2) }; // top
		return { row: index - (2 * cols + rows - 3), col: cols - 1 }; // right, top -> bottom
	}

	let isDesktop = $state(false);
	$effect(() => {
		const mq = window.matchMedia('(min-width: 1024px)');
		const sync = () => (isDesktop = mq.matches);
		sync();
		mq.addEventListener('change', sync);
		return () => mq.removeEventListener('change', sync);
	});

	function playersAt(index: number): Player[] {
		return players.filter((p) => visualPositions[p.id] === index);
	}
</script>

<div class="board-shell" data-board>
	<div
		class="board-grid"
		style="grid-template-columns: repeat({isDesktop ? 8 : 7}, minmax(0, 1fr)); grid-template-rows: repeat({isDesktop ? 8 : 9}, minmax(0, 1fr));"
	>
		{#each SPACES as space (space.index)}
			{@const cell = cellFor(space.index, isDesktop ? 8 : 7, isDesktop ? 8 : 9)}
			<div style="grid-row: {cell.row + 1}; grid-column: {cell.col + 1};" class="tile-cell">
				<BoardTile
					{space}
					playersHere={playersAt(space.index)}
					{activePlayerId}
					{hoppingPlayerId}
					warpFlash={warpFlashTiles.includes(space.index)}
					captureFlash={captureFlashTiles.includes(space.index)}
				/>
			</div>
		{/each}
		{#if isDesktop}
			<div class="board-center">
				{@render hud()}
			</div>
		{/if}
	</div>
	{#if !isDesktop}
		<div class="board-hud-dock">
			{@render hud()}
		</div>
	{/if}
</div>

<style>
	.board-shell {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-height: 0;
		width: 100%;
		max-width: 100vw;
	}
	.board-grid {
		position: relative;
		display: grid;
		grid-template-columns: repeat(8, minmax(0, 1fr));
		grid-template-rows: repeat(8, minmax(0, 1fr));
		gap: 2px;
		flex: 1;
		min-height: 0;
		width: 100%;
		padding: 6px;
		background:
			radial-gradient(circle at 50% 50%, rgba(143, 123, 255, 0.07), transparent 60%),
			linear-gradient(180deg, #0a101d, #060a13);
		border: 1px solid var(--border-strong);
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08), 0 8px 30px rgba(0, 0, 0, 0.6);
	}
	.tile-cell {
		min-width: 0;
		min-height: 0;
	}
	.board-center {
		grid-row: 2 / span 6;
		grid-column: 2 / span 6;
		min-width: 0;
		min-height: 0;
		display: flex;
	}
	.board-hud-dock {
		flex: none;
		padding: 6px 6px 10px;
		max-height: 46dvh;
		overflow-y: auto;
	}
	@media (max-width: 1023px) {
		.board-grid {
			flex: none;
			height: 66dvh;
			min-height: 440px;
		}
	}
</style>
