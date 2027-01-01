<script lang="ts">
	import { BOARD } from '$lib/engine/board';
	import { gameStore } from '$lib/stores/game.svelte';
	import CommandDeck from '../hud/CommandDeck.svelte';
	import Tile from './Tile.svelte';

	const game = $derived(gameStore.game);
	const ships = $derived(game ? game.players.map((player) => ({ player, displayPos: gameStore.displayPositions[player.id] ?? player.position })) : []);
	const settled = $derived(!gameStore.busy);
</script>

<div class="board-shell">
	<div class="board-grid" role="region" aria-label="28-sector orbital board">
		{#if game}
			{#each BOARD as space (space.index)}
				<Tile {space} {ships} activeShipId={game.currentPlayerIndex} {settled} />
			{/each}
		{/if}
		<div class="board-center">
			<CommandDeck />
		</div>
	</div>
</div>

<style>
	.board-shell {
		height: 100dvh;
		width: 100%;
		padding: clamp(4px, 1vh, 10px);
		background:
			radial-gradient(circle at 50% 40%, rgb(143 123 255 / 0.08), transparent 55%),
			var(--background);
		box-sizing: border-box;
		overflow: hidden;
	}
	.board-grid {
		position: relative;
		display: grid;
		grid-template-columns: repeat(8, minmax(0, 1fr));
		grid-template-rows: repeat(8, minmax(0, 1fr));
		gap: clamp(3px, 0.6vmin, 7px);
		height: 100%;
		width: 100%;
		perspective: 1400px;
	}
	@media (max-width: 520px) {
		/* Reclaim ~11px of tile width so long sector names fit on one line. */
		.board-shell {
			padding: 2px;
		}
		.board-grid {
			gap: 2px;
		}
	}
	.board-center {
		position: absolute;
		left: 12.5%;
		right: 12.5%;
		top: 12.5%;
		bottom: 12.5%;
		padding: clamp(4px, 0.8vmin, 10px);
		box-sizing: border-box;
		pointer-events: auto;
	}
</style>
