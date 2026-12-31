<script lang="ts">
	import { BOARD } from "$lib/engine/board";
	import { gameStore } from "$lib/stores/game.svelte";
	import FxLayer from "./FxLayer.svelte";
	import FlightLayer from "./FlightLayer.svelte";
	import Tile, { type TileHighlight } from "./Tile.svelte";
	import { cellFor } from "./geometry";

	const players = $derived(gameStore.game?.players ?? []);
	const activePlayerId = $derived(gameStore.game?.players[gameStore.game.currentPlayerIndex]?.id ?? null);
	const hidePlayerId = $derived(gameStore.flight?.playerIndex ?? null);

	function highlightFor(index: number): TileHighlight {
		for (const fx of gameStore.fxList) {
			if (fx.kind === "warp" && (fx.from === index || fx.to === index)) return "warp";
			if (fx.kind === "capture" && fx.to === index) return "capture";
		}
		const flight = gameStore.flight;
		if (flight && flight.step >= 0 && flight.path[flight.step] === index) return "land";
		return "none";
	}
</script>

<div class="board relative h-full w-full" data-board>
	<div
		class="board-grid grid h-full w-full"
		style="grid-template-columns: repeat(8, minmax(0, 1fr)); grid-template-rows: repeat(8, minmax(0, 1fr));"
	>
		{#each BOARD as space (space.index)}
			{@const cell = cellFor(space.index)}
			<Tile
				{space}
				{players}
				{hidePlayerId}
				{activePlayerId}
				highlight={highlightFor(space.index)}
				style="grid-row: {cell.row + 1}; grid-column: {cell.col + 1};"
			/>
		{/each}
		<div class="board-void" style="grid-row: 2 / 8; grid-column: 2 / 8;" aria-hidden="true">
			<span class="void-reticle"></span>
			<span class="void-reticle void-reticle-inner"></span>
		</div>
	</div>
	<FlightLayer />
	<FxLayer />
</div>

<style>
	.board-grid {
		position: relative;
		z-index: 1;
	}

	/* Reserved center region: the Command Deck docks here on wide layouts. */
	.board-void {
		position: relative;
		display: grid;
		place-items: center;
		margin: 6px;
		border: 1px solid color-mix(in srgb, var(--border) 70%, transparent);
		border-radius: 8px;
		background:
			radial-gradient(
				80% 80% at 50% 50%,
				color-mix(in srgb, var(--signal-ion) 5%, transparent),
				transparent 70%
			);
	}

	.void-reticle {
		position: absolute;
		width: 46%;
		aspect-ratio: 1;
		border-radius: 50%;
		border: 1px dashed color-mix(in srgb, var(--signal-ion) 22%, transparent);
	}

	.void-reticle-inner {
		width: 30%;
		border-style: solid;
		border-color: color-mix(in srgb, var(--signal-violet) 16%, transparent);
	}
</style>