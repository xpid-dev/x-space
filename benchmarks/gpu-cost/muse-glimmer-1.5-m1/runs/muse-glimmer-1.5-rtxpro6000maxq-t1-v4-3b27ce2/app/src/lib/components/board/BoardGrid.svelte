<script lang="ts">
	import { BOARD } from "$lib/engine/board.js";
	import type { GameState } from "$lib/engine/types.js";
	import type { Snippet } from "svelte";
	import { chooseGeometry, perimeterCell } from "./geometry.js";
	import Tile, { type DockedShip } from "./Tile.svelte";

	interface Props {
		game: GameState;
		/** Animated display position per player id (may lag settled state). */
		displayPositions: number[];
		hoppingPlayerId: number | null;
		warpingPlayerId: number | null;
		capturedPlayerId: number | null;
		center: Snippet;
	}
	let {
		game,
		displayPositions,
		hoppingPlayerId,
		warpingPlayerId,
		capturedPlayerId,
		center,
	}: Props = $props();

	let container: HTMLDivElement | undefined = $state();
	let cols = $state(8);
	let rows = $state(8);

	$effect(() => {
		const el = container;
		if (!el) return;
		const update = () => {
			const rect = el.getBoundingClientRect();
			if (rect.width === 0 || rect.height === 0) return;
			const next = chooseGeometry(rect.width / rect.height);
			cols = next.cols;
			rows = next.rows;
		};
		update();
		const observer = new ResizeObserver(update);
		observer.observe(el);
		return () => observer.disconnect();
	});

	const shipsByTile = $derived.by(() => {
		const map: Record<number, DockedShip[]> = {};
		for (const player of game.players) {
			const display = displayPositions[player.id] ?? player.position;
			const ship: DockedShip = {
				id: player.id,
				label: `P${player.id + 1}`,
				hull: player.hull,
				color: player.color,
				position: display,
				settledPosition: player.position,
				active: game.currentPlayerIndex === player.id,
				hopping: hoppingPlayerId === player.id,
				warping: warpingPlayerId === player.id,
				trapped: capturedPlayerId === player.id,
			};
			(map[display] ??= []).push(ship);
		}
		return map;
	});
</script>

<div
	bind:this={container}
	class="board-grid"
	data-animating={hoppingPlayerId !== null || warpingPlayerId !== null || capturedPlayerId !== null}
	style="grid-template-columns: repeat({cols}, minmax(0, 1fr)); grid-template-rows: repeat({rows}, minmax(0, 1fr));"
	role="region"
	aria-label="28 sector tactical board"
>
	{#each BOARD as space (space.index)}
		{@const cell = perimeterCell(space.index, cols, rows)}
		<div class="tile-cell" style="grid-column: {cell.col}; grid-row: {cell.row};">
			<Tile {space} ships={shipsByTile[space.index] ?? []} isActive={space.index === (displayPositions[game.currentPlayerIndex] ?? 0)} />
		</div>
	{/each}
	<div class="board-center" style="grid-column: 2 / {cols}; grid-row: 2 / {rows}">
		{@render center()}
	</div>
</div>

<style>
	.board-grid {
		display: grid;
		gap: 6px;
		width: 100%;
		height: 100%;
		min-height: 0;
		padding: 6px;
		background:
			radial-gradient(circle at 50% 50%, rgba(143, 123, 255, 0.06), transparent 60%),
			linear-gradient(160deg, #0a101d, #060a13);
		border: 1px solid var(--border-strong);
		border-radius: 12px;
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08), 0 10px 30px rgba(0, 0, 0, 0.6);
	}
	.tile-cell {
		min-width: 0;
		min-height: 0;
		display: flex;
	}
	.tile-cell > :global(.tile) {
		flex: 1;
	}
	.board-center {
		min-width: 0;
		min-height: 0;
		display: flex;
	}
	.board-center > :global(*) {
		flex: 1;
		min-height: 0;
	}
	@media (max-width: 480px) {
		.board-grid {
			gap: 4px;
			padding: 4px;
		}
	}
</style>
