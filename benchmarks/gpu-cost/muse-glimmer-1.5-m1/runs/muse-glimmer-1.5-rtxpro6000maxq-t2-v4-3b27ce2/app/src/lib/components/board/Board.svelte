<script lang="ts">
	import type { Snippet } from "svelte";
	import { BOARD } from "$lib/engine/board";
	import type { Player } from "$lib/engine/types";
	import Tile from "./Tile.svelte";
	import { interiorRect, tileRects, type TileRect } from "./boardGeometry";

	let {
		players,
		displayPositions,
		activePlayerId,
		animating,
		fxSpace,
		fxKind,
		children,
	}: {
		players: Player[];
		displayPositions: number[];
		activePlayerId: number;
		animating: boolean;
		fxSpace: number | null;
		fxKind: "warp" | "trapped" | "earth" | null;
		children?: Snippet;
	} = $props();

	let container = $state<HTMLDivElement | null>(null);
	let rects = $state<TileRect[]>(tileRects(1440, 900));
	let inner = $state(interiorRect(1440, 900));
	let lastSize = { w: 0, h: 0 };

	$effect(() => {
		if (!container) return;
		const el = container;
		const ro = new ResizeObserver((entries) => {
			const entry = entries[0];
			if (!entry) return;
			const { width, height } = entry.contentRect;
			// Hysteresis: ignore sub-8px viewport-chrome jitter so geometry
			// never flips mid-turn.
			if (Math.abs(width - lastSize.w) < 8 && Math.abs(height - lastSize.h) < 8 && lastSize.w !== 0) return;
			lastSize = { w: width, h: height };
			rects = tileRects(width, height);
			inner = interiorRect(width, height);
		});
		ro.observe(el);
		return () => ro.disconnect();
	});

	function shipsOn(index: number): Player[] {
		return players
			.filter((p) => displayPositions[p.id] === index)
			.map((p) => ({ ...p, position: displayPositions[p.id] ?? p.position }));
	}
</script>

<div bind:this={container} class="board" data-testid="board">
	{#each BOARD as space, i (space.index)}
		<Tile
			{space}
			rect={rects[i] ?? { left: 0, top: 0, width: 10, height: 10 }}
			ships={shipsOn(space.index)}
			active={displayPositions[activePlayerId] === space.index}
			hopping={animating && displayPositions[activePlayerId] === space.index}
			fx={fxSpace === space.index ? fxKind : null}
		/>
	{/each}
	<div class="board__deck" style="left: {inner.left}%; top: {inner.top}%; width: {inner.width}%; height: {inner.height}%;">
		{@render children?.()}
	</div>
</div>

<style>
	.board {
		position: relative;
		width: 100%;
		height: 100dvh;
		overflow: hidden;
		background:
			radial-gradient(circle at 50% 42%, rgb(143 123 255 / 0.07), transparent 55%),
			var(--background);
	}
	.board__deck {
		position: absolute;
		display: flex;
		min-height: 0;
	}
</style>
