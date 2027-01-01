<script lang="ts">
	import { SPACES } from "$lib/engine/board";
	import { pickShape, ringPosition } from "$lib/geometry";
	import { gameStore } from "$lib/stores/game.svelte";
	import CommandDeck from "../hud/CommandDeck.svelte";
	import Tile from "./Tile.svelte";

	let wrap = $state<HTMLDivElement | null>(null);
	let shape = $state({ cols: 8, rows: 8 });

	$effect(() => {
		const el = wrap;
		if (!el) return;
		const ro = new ResizeObserver((entries) => {
			const entry = entries[0];
			if (entry) {
				const r = entry.contentRect;
				if (r.height > 0) shape = pickShape(r.width / r.height);
			}
		});
		ro.observe(el);
		return () => ro.disconnect();
	});

	function shipsAt(index: number) {
		return (gameStore.state?.players ?? []).filter((p) => (gameStore.animPosition[p.id] ?? p.position) === index);
	}
</script>

<div class="board-wrap" bind:this={wrap} data-testid="board">
	<div
		class="board-grid"
		style="grid-template-columns: repeat({shape.cols}, 1fr); grid-template-rows: repeat({shape.rows}, 1fr);"
	>
		{#each SPACES as space (space.id)}
			{@const pos = ringPosition(space.id, shape.cols, shape.rows)}
			<Tile {space} ships={shipsAt(space.id)} flyingPlayerId={gameStore.flyingPlayerId} row={pos.row} col={pos.col} />
		{/each}
		<div class="center-deck" style="grid-row: 2 / {shape.rows}; grid-column: 2 / {shape.cols}">
			<CommandDeck />
		</div>
	</div>
</div>

<style>
	.board-wrap {
		height: 100dvh;
		width: 100%;
		padding: 8px;
		box-sizing: border-box;
		overflow: hidden;
		background:
			radial-gradient(ellipse 70% 50% at 50% 0%, rgba(143, 123, 255, 0.12), transparent),
			var(--background);
	}
	.board-grid {
		display: grid;
		gap: 4px;
		height: 100%;
		width: 100%;
	}
	.center-deck {
		display: flex;
		min-height: 0;
		min-width: 0;
		padding: 4px;
	}
	@media (max-width: 520px) {
		.board-wrap {
			padding: 5px;
		}
		.board-grid {
			gap: 3px;
		}
	}
</style>
