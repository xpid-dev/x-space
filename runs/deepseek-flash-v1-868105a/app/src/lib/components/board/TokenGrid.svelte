<script lang="ts">
	import type { Player } from '$lib/engine/types';
	import ShipGlyph from './ShipGlyph.svelte';
	import { PLAYER_HEX } from './theme';

	let {
		players,
		activePlayerId
	}: {
		players: Player[];
		activePlayerId: number;
	} = $props();
</script>

<div
	class="token-grid"
	aria-label={players.length === 0
		? 'No ships at this location'
		: `${players.length} ship${players.length === 1 ? '' : 's'} at this location`}
	aria-hidden={players.length === 0 ? 'true' : undefined}
>
	{#each [0, 1, 2, 3] as slot (slot)}
		{@const player = players.find((candidate) => candidate.id === slot)}
		<span class="token-slot">
			{#if player}
				<span
					class={[
						'ship',
						{ 'is-active': player.id === activePlayerId, 'is-trapped': player.inBlackHole }
					]}
					style:--ship={PLAYER_HEX[player.color]}
					data-testid={`token-p${player.id}`}
					data-player-id={player.id}
					data-color={player.color}
					data-icon={player.icon}
					role="img"
					aria-label={`${player.name}${player.inBlackHole ? ', trapped in the Black Hole' : ''}`}
					title={`${player.name}${player.inBlackHole ? ' — trapped in the Black Hole' : ''}`}
				>
					<ShipGlyph icon={player.icon} size={7} strokeWidth={2.6} />
				</span>
			{/if}
		</span>
	{/each}
</div>

<style>
	.token-grid {
		position: absolute;
		right: clamp(2px, 0.35vw, 5px);
		bottom: clamp(2px, 0.35vw, 5px);
		z-index: 3;
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		gap: 1px;
		width: clamp(15px, 2.25vw, 30px);
		aspect-ratio: 1;
		pointer-events: none;
	}

	.token-slot {
		display: grid;
		min-width: 0;
		min-height: 0;
		place-items: center;
	}

	.ship {
		display: grid;
		width: 78%;
		aspect-ratio: 1;
		place-items: center;
		border: 1px solid #020617;
		border-radius: 999px;
		background: var(--ship);
		box-shadow: 0 1px 3px rgb(0 0 0 / 0.75);
		color: #020617;
	}

	.ship :global(svg) {
		stroke-width: 2.6;
	}

	.ship.is-active {
		outline: 1.5px solid var(--ship);
		outline-offset: 1px;
	}

	.ship.is-trapped {
		background: color-mix(in srgb, var(--ship) 55%, #020617);
		border-color: #fb923c;
	}
</style>
