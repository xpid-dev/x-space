<script lang="ts">
	import type { Snippet } from "svelte";
	import { SPACES } from "$lib/engine/board";
	import type { GameState, Player } from "$lib/engine/types";
	import { ringLayout, type RingLayout } from "./ringLayout";
	import Tile from "./Tile.svelte";

	let {
		game,
		displayPositions,
		children,
	}: {
		game: GameState;
		/** Player id → displayed ring index (choreography may lag settled state). */
		displayPositions: Record<number, number>;
		children: Snippet;
	} = $props();

	let container: HTMLDivElement | undefined = $state();
	let layout: RingLayout = $state(ringLayout(1024, 768));

	$effect(() => {
		const el = container;
		if (el === undefined) return;
		const update = () =>
			(layout = ringLayout(Math.max(el.clientWidth, 1), Math.max(el.clientHeight, 1)));
		update();
		const observer = new ResizeObserver(update);
		observer.observe(el);
		return () => observer.disconnect();
	});

	const activePlayer = $derived(game.players[game.currentPlayerIndex]);

	const placedTiles = $derived(
		layout.positions.flatMap((cell, index) => {
			const space = SPACES[index];
			return space === undefined ? [] : [{ cell, space }];
		}),
	);

	function tokensOn(index: number): Player[] {
		return game.players.filter((p) => displayPositions[p.id] === index);
	}
</script>

<div bind:this={container} class="board-frame">
	<div
		class="board-grid"
		style="grid-template-columns: repeat({layout.cols}, minmax(0, 1fr)); grid-template-rows: repeat({layout.rows}, minmax(0, 1fr));"
	>
		{#each placedTiles as placed (placed.space.index)}
			<Tile
				space={placed.space}
				row={placed.cell.row}
				col={placed.cell.col}
				tokens={tokensOn(placed.space.index)}
				activePlayerId={activePlayer?.id ?? -1}
			/>
		{/each}
	</div>
	<div
		class="center-void"
		style="left: {100 / layout.cols}%; top: {100 / layout.rows}%; width: {((layout.cols - 2) * 100) / layout.cols}%; height: {((layout.rows - 2) * 100) / layout.rows}%;"
	>
		{@render children()}
	</div>
</div>

<style>
	.board-frame {
		position: relative;
		width: 100%;
		height: 100%;
		min-height: 0;
	}
	.board-grid {
		display: grid;
		gap: 3px;
		width: 100%;
		height: 100%;
	}
	.center-void {
		position: absolute;
		padding: 3px;
	}
</style>
