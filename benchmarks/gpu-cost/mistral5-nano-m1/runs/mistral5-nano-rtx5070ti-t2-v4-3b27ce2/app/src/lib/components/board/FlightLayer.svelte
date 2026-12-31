<script lang="ts">
	import type { Player } from '$lib/engine/types';
	import type { FlightEffect, Phase } from '$lib/stores/game.svelte';
	import { flightOffset, isFlightPhase, isFlightPresentationPhase } from './layout';
	import ShipToken from './ShipToken.svelte';

	let {
		player,
		position,
		phase,
		fx,
		step,
	}: {
		player: Player | null;
		position: number;
		phase: Phase;
		fx: FlightEffect | null;
		step: number;
	} = $props();

	const offset = $derived(flightOffset(position));
	const duration = $derived(
		phase === 'flight' ? 160 : fx?.stage === 'exit' ? fx.durationMs : 160,
	);
	const effect = $derived(
		fx && (fx.stage === 'resolve' || fx.stage === 'exit') ? fx.kind : null,
	);
</script>

{#if player && isFlightPresentationPhase(phase)}
	<div class="flight-layer" class:prestage={!isFlightPhase(phase)} aria-hidden={!isFlightPhase(phase)}>
		<div
			class="flight-token"
			data-player={player.id}
			data-space={position}
			style={`--flight-x:${offset.x}%;--flight-y:${offset.y}%;--flight-duration:${duration}ms`}
		>
			{#key step}
				<div class="flight-hop">
					<ShipToken
						{player}
						{position}
						active
						moving={phase === 'flight'}
						arriving={phase === 'arrival' && !fx}
						{effect}
						effectDuration={fx?.durationMs}
						trackPosition={false}
					/>
				</div>
			{/key}
		</div>
	</div>
{/if}

<style>
	.flight-layer {
		position: absolute;
		z-index: 30;
		inset: 0;
		overflow: hidden;
		pointer-events: none;
		transform-style: preserve-3d;
	}

	.flight-layer.prestage {
		opacity: 0;
		contain: layout paint;
	}

	.flight-token {
		position: absolute;
		top: 0;
		left: 0;
		width: 12.5%;
		height: 12.5%;
		transform: translate(var(--flight-x), var(--flight-y));
		transition: transform var(--flight-duration, 160ms) cubic-bezier(.2, .75, .25, 1);
		transform-style: preserve-3d;
		will-change: transform;
	}

	.flight-hop {
		display: grid;
		place-items: center;
		width: 100%;
		height: 100%;
		padding: 10%;
		transform-style: preserve-3d;
	}
</style>
