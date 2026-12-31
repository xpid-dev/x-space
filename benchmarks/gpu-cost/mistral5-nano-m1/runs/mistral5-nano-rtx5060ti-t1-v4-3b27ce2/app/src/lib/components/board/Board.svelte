<script lang="ts" module>
	import type { Snippet } from 'svelte';
	import { BOARD } from '$lib/engine/board';
	import type { GameState } from '$lib/engine/types';
	import type { FlightState, SpecialFx } from './choreography';
	import Tile from './Tile.svelte';
	import FlightFX from './FlightFX.svelte';

	function tileArea(index: number): { row: number; column: number } {
		if (index <= 7) return { row: 8, column: 8 - index };
		if (index <= 14) return { row: 15 - index, column: 1 };
		if (index <= 21) return { row: 1, column: index - 13 };
		return { row: index - 20, column: 8 };
	}

	/** A 4×12 perimeter has exactly 28 cells and preserves ring order on phones. */
	function mobileTileArea(index: number): { row: number; column: number } {
		if (index <= 3) return { row: 13, column: 4 - index };
		if (index <= 14) return { row: 16 - index, column: 1 };
		if (index <= 17) return { row: 2, column: index - 13 };
		return { row: index - 15, column: 4 };
	}
</script>

<script lang="ts">
	let {
		gameState,
		activePlayerId,
		hud,
		fx,
		earthFx,
		flight,
	}: {
		gameState: GameState;
		activePlayerId?: number;
		hud: Snippet;
		fx: SpecialFx;
		earthFx: boolean;
		flight: FlightState | null;
	} = $props();

	let boardElement = $state<HTMLDivElement>();
	let activeShip = $derived(gameState.players.find((player) => player.id === activePlayerId) ?? gameState.players[0]);
	let flightShip = $derived(gameState.players.find((player) => player.id === flight?.playerId));
</script>

<div class="board-grid" bind:this={boardElement} data-board-layout="perimeter">
	<div class="orbital-grid" aria-hidden="true"></div>
	{#each BOARD as space (space.index)}
		{@const area = tileArea(space.index)}
		{@const mobileArea = mobileTileArea(space.index)}
		<Tile
			{space}
			players={gameState.players}
			{activePlayerId}
			row={area.row}
			column={area.column}
			mobileRow={mobileArea.row}
			mobileColumn={mobileArea.column}
			{fx}
			{earthFx}
			{flight}
		/>
	{/each}
	<div class="hud-slot">{@render hud()}</div>
	{#if boardElement}
		{#if flight && flightShip}
			<FlightFX
				board={boardElement}
				mode="hop"
				from={flight.from}
				to={flight.to}
				hull={flightShip.hull}
				livery={flightShip.livery}
				callsign={flightShip.callsign}
			/>
		{/if}
		{#if fx?.kind === 'warp' && activeShip}
			<FlightFX
				board={boardElement}
				mode="warp"
				from={fx.from}
				to={fx.to}
				chargeMs={fx.chargeMs}
				durationMs={fx.durationMs}
				hull={activeShip.hull}
				livery={activeShip.livery}
				callsign={activeShip.callsign}
			/>
		{:else if fx?.kind === 'black-hole' && activeShip}
			<FlightFX
				board={boardElement}
				mode="capture"
				from={fx.index}
				to={fx.index}
				chargeMs={fx.chargeMs}
				durationMs={fx.durationMs}
				hull={activeShip.hull}
				livery={activeShip.livery}
				callsign={activeShip.callsign}
			/>
		{/if}
	{/if}
</div>

<style>
	.board-grid {
		position: relative;
		display: grid;
		grid-template-columns: repeat(8, minmax(0, 1fr));
		grid-template-rows: repeat(8, minmax(0, 1fr));
		width: 100%;
		height: 100dvh;
		min-height: 640px;
		overflow: hidden;
		isolation: isolate;
		background:
			radial-gradient(circle at 50% 45%, rgb(24 38 64 / 55%), transparent 42%),
			radial-gradient(circle at 15% 20%, rgb(75 225 255 / 5%), transparent 25%),
			var(--background);
	}
	.orbital-grid {
		position: absolute;
		inset: 0;
		z-index: -1;
		opacity: .32;
		background-image:
			linear-gradient(rgb(42 56 82 / 18%) 1px, transparent 1px),
			linear-gradient(90deg, rgb(42 56 82 / 18%) 1px, transparent 1px),
			radial-gradient(circle, rgb(154 167 192 / 45%) 1px, transparent 1.5px);
		background-size: 12.5% 12.5%, 12.5% 12.5%, 83px 83px;
		mask-image: radial-gradient(circle at center, black, transparent 78%);
	}
	.hud-slot {
		grid-row: 2 / 8;
		grid-column: 2 / 8;
		z-index: 5;
		min-width: 0;
		min-height: 0;
		padding: 8px;
	}
	@media (max-width: 1000px) and (min-width: 601px) {
		.board-grid { min-height: 760px; }
		.hud-slot { padding: 6px; }
	}
	@media (max-width: 600px) {
		.board-grid {
			grid-template-columns: repeat(4, minmax(0, 1fr));
			grid-template-rows: 0 repeat(12, minmax(84px, auto));
			height: auto;
			min-height: 100dvh;
			padding-bottom: calc(var(--dock-h) + 12px);
			overflow: visible;
		}
		.orbital-grid { background-size: 25% 84px, 25% 84px, 64px 64px; }
		.hud-slot {
			position: fixed;
			inset: auto 0 0;
			z-index: 50;
			height: var(--dock-h);
			padding: 8px;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.board-grid * { scroll-behavior: auto; }
	}
</style>
