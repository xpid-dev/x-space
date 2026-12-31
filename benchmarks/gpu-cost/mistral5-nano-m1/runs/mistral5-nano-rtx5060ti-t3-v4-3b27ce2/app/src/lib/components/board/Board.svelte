<script lang="ts">
	import { BOARD } from '$lib/engine/board';
	import { game } from '$lib/stores/game.svelte';
	import CommandDeck from '$lib/components/hud/CommandDeck.svelte';
	import FlightToken from './FlightToken.svelte';
	import { ringGridPosition } from './layout';
	import Tile from './Tile.svelte';

	let stage: HTMLElement | undefined = $state();
	const activeFlight = $derived(game.motion?.flight ?? null);
	const flightPlayer = $derived(
		activeFlight
			? game.game.players.find((player) => player.id === game.motion?.playerId)
			: undefined,
	);
</script>

<section class="board-stage" data-testid="board" aria-label="28-sector tactical star chart" bind:this={stage}>
	<div class="board-grid">
		{#each BOARD as space (space.index)}
			{@const grid = ringGridPosition(space.index)}
			<Tile
				{space}
				occupants={game.occupants(space.index)}
				activePlayerId={game.currentPlayer.id}
				column={grid.column}
				row={grid.row}
				earthPulse={game.earthFx !== null}
				motion={game.motion}
			/>
		{/each}
	</div>
	{#if activeFlight && flightPlayer}
		<FlightToken player={flightPlayer} flight={activeFlight} {stage} />
	{/if}
	<div class="hud-dock">
		<CommandDeck />
	</div>
</section>

<style>
	.board-stage {
		position: relative;
		display: grid;
		grid-template-columns: repeat(8, minmax(0, 1fr));
		grid-template-rows: repeat(8, minmax(0, 1fr));
		gap: 4px;
		height: calc(100dvh - 58px);
		min-height: 560px;
		padding: 8px;
		overflow: hidden;
		background:
			radial-gradient(circle at 50% 45%, rgb(75 225 255 / 5%), transparent 38%),
			radial-gradient(circle at 15% 20%, rgb(143 123 255 / 7%), transparent 25%),
			var(--background);
	}

	.board-stage::before {
		position: absolute;
		inset: 0;
		pointer-events: none;
		content: '';
		background-image:
			radial-gradient(circle, rgb(233 238 251 / 35%) 0 1px, transparent 1.5px),
			radial-gradient(circle, rgb(75 225 255 / 25%) 0 1px, transparent 1.5px);
		background-position: 0 0, 37px 53px;
		background-size: 83px 83px, 127px 127px;
		opacity: 0.45;
	}

	.board-grid {
		display: contents;
	}

	.hud-dock {
		z-index: 3;
		grid-column: 2 / 8;
		grid-row: 2 / 8;
		min-width: 0;
		min-height: 0;
	}

	@media (max-width: 700px) {
		.board-stage {
			display: flex;
			flex-direction: column;
			gap: 8px;
			height: auto;
			min-height: calc(100dvh - 54px);
			padding: 6px 6px 12px;
			overflow: visible;
		}

		.board-grid {
			display: grid;
			grid-template-columns: repeat(8, minmax(0, 1fr));
			grid-template-rows: repeat(8, minmax(210px, auto));
			gap: 4px;
			order: 2;
			width: 100%;
			min-width: 0;
		}

		.hud-dock {
			order: 1;
			width: 100%;
		}
	}
</style>
