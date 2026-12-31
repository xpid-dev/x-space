<script lang="ts">
	import type { FlightEffect, Phase } from '$lib/stores/game.svelte';
	import type { Player, Space } from '$lib/engine/types';
	import ShipToken from './ShipToken.svelte';
	import SpaceIcon from './SpaceIcon.svelte';

	let {
		space,
		players,
		positions,
		activePlayerId,
		phase,
		fx,
		flightPlayerId,
		effect = null,
		effectDuration,
	}: {
		space: Space;
		players: readonly Player[];
		positions: Record<number, number>;
		activePlayerId: number | null;
		phase: Phase;
		fx: FlightEffect | null;
		flightPlayerId: number | null;
		effect?: 'earth' | 'warp' | 'capture' | null;
		effectDuration?: number;
	} = $props();

	const docked = $derived(
		players.filter(
			(player) =>
				player.id !== flightPlayerId && (positions[player.id] ?? player.position) === space.index,
		),
	);

	function readout(): string {
		if (space.kind === 'property' || space.kind === 'galaxy') return `${space.price} CR`;
		if (space.kind === 'card') return space.readout;
		if (space.corner === 'earth') return `+${space.grant} CR GRANT`;
		if (space.corner === 'wormhole') return `WARP → ${String(space.destination).padStart(2, '0')}`;
		return `${space.fuelCost} CR FUEL`;
	}
</script>

<article
	class="space-tile"
	class:earth-effect={effect === 'earth'}
	class:warp-effect={effect === 'warp'}
	class:capture-effect={effect === 'capture'}
	data-space={space.index}
	data-kind={space.kind}
	style={`--space-color:${space.color};--effect-duration:${effectDuration ?? 600}ms`}
>
	<header class="tile-header">
		<span class="orbital-index">{String(space.index).padStart(2, '0')}</span>
		<span class="tile-emblem"><SpaceIcon {space} /></span>
	</header>
	<div class="tile-body">
		<div class="tile-copy">
			<span class="space-name">{space.name}</span>
			<span class="space-readout">{readout()}</span>
		</div>
		<div class="ship-dock" role="group" aria-label={`Ships docked at ${space.name}`}>
			{#each docked as player (player.id)}
				<ShipToken
					{player}
					position={positions[player.id] ?? player.position}
					active={activePlayerId === player.id}
					moving={phase === 'flight' && activePlayerId === player.id}
					arriving={phase === 'arrival' && !fx && activePlayerId === player.id}
					effect={activePlayerId === player.id && fx?.stage === 'resolve' ? fx.kind : null}
					{effectDuration}
				/>
			{/each}
		</div>
	</div>
</article>

<style>
	.space-tile {
		position: relative;
		display: flex;
		flex-direction: column;
		width: 100%;
		height: 100%;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
		padding: 4px;
		border: 1px solid var(--border-strong);
		background:
			linear-gradient(135deg, rgb(255 255 255 / 3%), transparent 45%),
			var(--card);
		box-shadow: inset 0 1px rgb(255 255 255 / 5%), 0 4px 10px rgb(0 0 0 / 25%);
		color: var(--foreground);
		isolation: isolate;
	}

	.space-tile::before {
		position: absolute;
		inset: 0 0 auto;
		height: 3px;
		background: var(--space-color);
		content: '';
		opacity: .9;
	}

	.tile-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		min-height: 18px;
		color: var(--space-color);
	}

	.orbital-index,
	.space-readout {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		letter-spacing: .08em;
	}

	.orbital-index {
		font-size: 9px;
		font-weight: 700;
	}

	.tile-emblem {
		width: 18px;
		height: 18px;
		flex: 0 0 18px;
	}

	.tile-body {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 2px;
		min-height: 0;
	}

	.tile-copy {
		display: flex;
		flex-direction: column;
		gap: 1px;
		min-width: 0;
	}

	.space-name {
		font-size: clamp(9px, .85vw, 13px);
		font-weight: 600;
		line-height: 1.05;
		overflow-wrap: anywhere;
	}

	.space-readout {
		color: var(--muted-foreground);
		font-size: 8px;
		line-height: 1.1;
		overflow-wrap: anywhere;
	}

	.ship-dock {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		grid-template-rows: repeat(2, minmax(0, 1fr));
		gap: 1px;
		align-self: flex-end;
		width: 46px;
		height: 36px;
		margin-top: auto;
		padding: 2px;
		border: 1px solid var(--border-strong);
		background:
			linear-gradient(var(--border) 1px, transparent 1px),
			linear-gradient(90deg, var(--border) 1px, transparent 1px),
			rgb(3 7 15 / 75%);
		background-size: 50% 50%;
		box-shadow: inset 0 0 0 1px rgb(0 0 0 / 35%);
	}

	.earth-effect::after,
	.warp-effect::after,
	.capture-effect::after {
		position: absolute;
		z-index: 4;
		inset: 15%;
		border: 2px solid var(--space-color);
		border-radius: 50%;
		content: '';
		pointer-events: none;
		animation: sector-pulse var(--effect-duration, 600ms) ease-out both;
	}

	.warp-effect::after { border-radius: 20%; }

	@keyframes sector-pulse {
		from { opacity: 1; transform: scale(.35) rotate(0deg); }
		to { opacity: 0; transform: scale(1.35) rotate(100deg); }
	}

	@media (max-width: 760px) {
		.space-tile { padding: 2px 3px; }
		.tile-header { min-height: 10px; }
		.orbital-index { font-size: 7px; }
		.tile-emblem { width: 10px; height: 10px; flex-basis: 10px; }
		.tile-body { gap: 0; }
		.tile-copy { flex: 0 0 auto; }
		.space-name {
			font-size: 8px;
			line-height: 1.1;
			letter-spacing: -.02em;
			hyphens: auto;
			overflow-wrap: anywhere;
		}
		.space-tile[data-kind='card'] .space-name { font-size: 7px; }
		.space-readout {
			display: block;
			font-size: 7px;
			line-height: 1.05;
			letter-spacing: -.03em;
			overflow-wrap: anywhere;
		}
		.ship-dock { flex: 0 0 22px; width: 22px; height: 22px; padding: 1px; gap: 0; }
	}
</style>
