<script lang="ts">
	import { BOARD } from "$lib/engine/board";
	import type { GameState, Player } from "$lib/engine/types";
	import type { Snippet } from "svelte";
	import { tileGridPosition } from "./choreography";
	import Tile from "./Tile.svelte";

	let {
		gameState,
		displayedPositions,
		activeTile = -1,
		flyingPlayerId = -1,
		warpTile = -1,
		captureTile = -1,
		earthFx = false,
		choreography = "settled",
		children,
	}: {
		gameState: GameState;
		displayedPositions: number[];
		activeTile?: number;
		flyingPlayerId?: number;
		warpTile?: number;
		captureTile?: number;
		earthFx?: boolean;
		choreography?: "animating" | "settled";
		children?: Snippet;
	} = $props();

	let frame: HTMLDivElement | undefined = $state();
	let size = $state({ width: 900, height: 700 });

	$effect(() => {
		if (!frame || typeof ResizeObserver === "undefined") return;
		const observer = new ResizeObserver((entries) => {
			const rect = entries[0]?.contentRect;
			if (rect) size = { width: Math.max(320, rect.width), height: Math.max(320, rect.height) };
		});
		observer.observe(frame);
		return () => observer.disconnect();
	});

	const tileW = $derived(size.width / 8);
	const tileH = $derived(size.height / 8);

	function shipsAt(index: number): Player[] {
		return gameState.players.filter((_, i) => displayedPositions[i] === index);
	}
</script>

<div class="board-frame" bind:this={frame} data-choreography={choreography}>
	{#each BOARD as space (space.index)}
		{@const pos = tileGridPosition(space.index)}
		<div
			class="tile-slot"
			style="left: {pos.col * tileW}px; top: {pos.row * tileH}px; width: {tileW}px; height: {tileH}px;"
		>
			<Tile
				{space}
				ships={shipsAt(space.index)}
				active={activeTile === space.index}
				{flyingPlayerId}
				warpFx={warpTile === space.index}
				captureFx={captureTile === space.index}
				earthFx={earthFx && space.index === 0}
			/>
		</div>
	{/each}
	<div
		class="center-void"
		style="left: {tileW}px; top: {tileH}px; width: {size.width - tileW * 2}px; height: {size.height - tileH * 2}px;"
	>
		{@render children?.()}
	</div>
</div>

<style>
	.board-frame {
		position: relative;
		width: 100%;
		height: 100dvh;
		min-height: 100dvh;
		overflow: hidden;
		background:
			radial-gradient(ellipse 60% 50% at 50% 40%, rgba(143, 123, 255, 0.1), transparent 60%),
			var(--background);
	}
	.tile-slot { position: absolute; }
	.tile-slot :global(.tile) { inset: 0; }
	.center-void {
		position: absolute;
		box-sizing: border-box;
		padding: clamp(6px, 1.2vw, 14px);
		display: flex;
		min-height: 0;
	}
</style>
