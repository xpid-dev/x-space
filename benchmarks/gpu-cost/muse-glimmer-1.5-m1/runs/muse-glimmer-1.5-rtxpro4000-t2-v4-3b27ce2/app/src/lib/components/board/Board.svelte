<script lang="ts">
	import { BOARD } from "$lib/engine/board.js";
	import type { GameState, Player } from "$lib/engine/types.js";
	import type { Snippet } from "svelte";
	import BoardTile from "./BoardTile.svelte";
	import { pickGrid, ringPlacement } from "./geometry.js";

	let {
		game,
		displayPositions,
		animating,
		centerHud = true,
		hoppingPlayerId = null,
		arrivingPlayerId = null,
		children,
	}: {
		game: GameState;
		displayPositions: number[];
		animating: boolean;
		centerHud?: boolean;
		hoppingPlayerId?: number | null;
		arrivingPlayerId?: number | null;
		children?: Snippet;
	} = $props();

	let container: HTMLDivElement | undefined = $state();
	let grid = $state({ rows: 8, cols: 8 });

	$effect(() => {
		if (!container) return;
		const apply = () => {
			const rect = container?.getBoundingClientRect();
			if (!rect) return;
			const next = pickGrid(rect.width, rect.height, !centerHud);
			// Only reassign on a real change: a fresh object every RO tick
			// would re-render the board even when the grid is unchanged.
			if (next.rows !== grid.rows || next.cols !== grid.cols) grid = next;
		};
		apply();
		const observer = new ResizeObserver(apply);
		observer.observe(container);
		return () => observer.disconnect();
	});

	const cells = $derived(ringPlacement(grid.rows, grid.cols));
	const occupantsAt = (index: number): Player[] =>
		game.players.filter((p) => (displayPositions[p.id] ?? p.position) === index);
</script>

<div class="board-wrap" bind:this={container} data-testid="board" data-animating={animating}>
	<div
		class="board-grid"
		role="group"
		aria-label="28-space orbital board"
		style="grid-template-rows: repeat({grid.rows}, minmax(0, 1fr)); grid-template-columns: repeat({grid.cols}, minmax(0, 1fr));"
	>
		{#each BOARD as space, i (space.index)}
			{@const cell = cells[i]}
			{#if cell}
				<BoardTile
					{space}
					row={cell.row + 1}
					col={cell.col + 1}
					wide={grid.cols <= 4}
					hoppingPlayerId={animating ? hoppingPlayerId : null}
					arrivingPlayerId={animating ? arrivingPlayerId : null}
					occupants={occupantsAt(space.index)}
					activePlayerId={game.currentPlayerIndex}
					displayPosition={(id: number) => displayPositions[id] ?? 0}
				/>
			{/if}
		{/each}
		{#if children && centerHud}
			<div class="center-void" style="grid-row: 2 / {grid.rows}; grid-column: 2 / {grid.cols}">
				{@render children()}
			</div>
		{/if}
	</div>
</div>

<style>
	.board-wrap { width: 100%; height: 100%; min-height: 0; }
	.board-grid {
		display: grid;
		gap: 4px;
		width: 100%;
		height: 100%;
		padding: 4px;
		background: radial-gradient(circle at 50% 50%, #0c1526 0%, var(--card) 62%);
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08), 0 8px 28px rgba(0, 0, 0, 0.55);
	}
	.center-void { min-width: 0; min-height: 0; display: flex; }
	.center-void > :global(*) { flex: 1; min-width: 0; min-height: 0; }
</style>
