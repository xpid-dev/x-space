<script lang="ts">
	import { BOARD } from '../../engine/board';
	import CommandDeck from '../hud/CommandDeck.svelte';
	import FxLayer from './FxLayer.svelte';
	import ShipTokens from './ShipTokens.svelte';
	import Tile from './Tile.svelte';
	import type { BoardMetrics } from './geometry';

	let boardEl = $state<HTMLDivElement | null>(null);
	let metrics = $state<BoardMetrics>({ width: 0, height: 0, cellW: 0, cellH: 0 });

	$effect(() => {
		if (!boardEl) return;
		const observer = new ResizeObserver((entries) => {
			const entry = entries[0];
			if (!entry) return;
			const width = entry.contentRect.width;
			const height = entry.contentRect.height;
			metrics = { width, height, cellW: width / 8, cellH: height / 8 };
		});
		observer.observe(boardEl);
		return () => observer.disconnect();
	});

	const tileMin = $derived(Math.max(1, Math.min(metrics.cellW, metrics.cellH)));
</script>

<div class="board-stage" bind:this={boardEl}>
	<div class="board-grid" style="--tile-min: {tileMin}px;">
		{#each BOARD as space, index (index)}
			<Tile {space} compact={metrics.cellW > 0 && metrics.cellW < 64} />
		{/each}
		<div class="center-void">
			<CommandDeck />
		</div>
	</div>
	{#if metrics.width > 0}
		<ShipTokens {metrics} />
		<FxLayer {metrics} />
	{/if}
</div>

<style>
	.board-stage {
		position: relative;
		width: 100%;
		height: 100%;
	}

	.board-grid {
		position: absolute;
		inset: clamp(6px, 1.2vmin, 14px);
		display: grid;
		grid-template-columns: repeat(8, 1fr);
		grid-template-rows: repeat(8, 1fr);
		border: 1px solid var(--border-strong);
		border-radius: 10px;
		background:
			radial-gradient(120% 90% at 50% 0%, rgba(143, 123, 255, 0.05) 0%, transparent 55%),
			var(--card);
		box-shadow:
			inset 0 0 0 1px rgba(233, 238, 251, 0.04),
			inset 0 0 60px rgba(0, 0, 0, 0.55),
			0 10px 40px rgba(0, 0, 0, 0.6);
		overflow: hidden;
	}

	.center-void {
		grid-row: 2 / 8;
		grid-column: 2 / 8;
		display: flex;
		align-items: center;
		justify-content: center;
		min-width: 0;
		min-height: 0;
		padding: clamp(6px, 1.5vmin, 20px);
		background:
			radial-gradient(80% 80% at 50% 45%, rgba(75, 225, 255, 0.045) 0%, transparent 70%),
			repeating-linear-gradient(0deg, transparent 0 23px, rgba(27, 37, 55, 0.5) 23px 24px),
			repeating-linear-gradient(90deg, transparent 0 23px, rgba(27, 37, 55, 0.5) 23px 24px);
		border-radius: 6px;
	}
</style>