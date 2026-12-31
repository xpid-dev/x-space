<script lang="ts">
	import { onDestroy } from 'svelte';
	import type { FlightFrame } from '$lib/choreography/types';
	import type { Player } from '$lib/engine/types';

	let {
		player,
		active = false,
		compact = false,
		moving = false,
		arriving = false,
		flight = null,
		trackPosition = false,
	}: {
		player: Player;
		active?: boolean;
		compact?: boolean;
		moving?: boolean;
		arriving?: boolean;
		flight?: FlightFrame | null;
		trackPosition?: boolean;
	} = $props();

	let shipElement = $state<HTMLDivElement | undefined>(undefined);
	let hopAnimations: Animation[] = [];
	const flightKind = $derived(flight?.kind ?? null);
	const flightDuration = $derived(flight?.duration ?? 160);
	const flightId = $derived(flight?.id ?? 0);

	$effect(() => {
		const element = shipElement;
		const currentFlight = flight;
		for (const animation of hopAnimations) animation.cancel();
		hopAnimations = [];
		if (!element || !currentFlight || currentFlight.id === 0 || currentFlight.kind !== 'hop') return;
		if (typeof globalThis.matchMedia === 'function' && globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		const offsets = currentFlight.hopOffsets ?? [0];
		const duration = currentFlight.hopDuration ?? currentFlight.duration;
		for (const offset of offsets) {
			const animation = element.animate(
				[
					{ transform: 'translateZ(0px) rotate(0deg) scale(1)' },
					{ transform: 'translateZ(19px) rotate(-7deg) scale(1.12)', offset: 0.45 },
					{ transform: 'translateZ(0px) rotate(0deg) scale(1)' },
				],
				{ duration, delay: offset, easing: 'ease-out', composite: 'add' },
			);
			hopAnimations.push(animation);
		}
	});

	onDestroy(() => {
		for (const animation of hopAnimations) animation.cancel();
	});
</script>

<div
	bind:this={shipElement}
	class="ship-token"
	class:active
	class:compact
	class:moving
	class:arriving
	class:warping={flightKind === 'warp'}
	class:capturing={flightKind === 'capture'}
	class:trapped={player.status.kind === 'black-hole'}
	data-player-id={player.id}
	data-position={trackPosition ? player.position : undefined}
	data-flight-id={flightId || undefined}
	data-testid={trackPosition ? `ship-${player.id}` : undefined}
	role="img"
	aria-label={`${player.name} · ${player.hull} hull · sector ${player.position}`}
	style={`--livery: ${player.livery}; --flight-duration: ${flightDuration}ms`}
>
	<svg viewBox="0 0 64 48" aria-hidden="true" focusable="false">
		<path class="engine-trail" d="M8 24h12" />
		{#if player.hull === 'vanguard'}
			<path d="M58 24 30 8 36 20 14 17 22 24 14 31l22-3Z" fill="var(--livery)" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
			<path d="m30 8 8 16-8 16" fill="none" stroke="currentColor" stroke-width="1.5" />
			<circle cx="39" cy="24" r="3" fill="currentColor" />
		{:else if player.hull === 'cassini'}
			<path d="M14 30 28 18h20l8 6-8 6H28Z" fill="var(--livery)" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
			<circle cx="39" cy="15" r="9" fill="none" stroke="currentColor" stroke-width="2" />
			<path d="M39 6v18M30 15h18M14 30l-6 5m12-5-4 8" fill="none" stroke="currentColor" stroke-width="1.5" />
			<circle cx="39" cy="15" r="3" fill="currentColor" />
		{:else if player.hull === 'helios'}
			<path d="M12 15h12l8 9-8 9H12l6-9Zm40 0H40l-8 9 8 9h12l-6-9Z" fill="var(--livery)" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
			<path d="M24 24h16M28 18l8 6-8 6" fill="none" stroke="currentColor" stroke-width="2" />
			<circle cx="18" cy="24" r="3" fill="currentColor" />
			<circle cx="46" cy="24" r="3" fill="currentColor" />
		{:else}
			<path d="m32 5 22 12v18L32 45 10 35V17Z" fill="var(--livery)" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
			<path d="m32 12 14 8v10l-14 8-14-8V20Z" fill="none" stroke="currentColor" stroke-width="1.5" />
			<path d="M32 12v28M18 20l28 10M46 20 18 30" fill="none" stroke="currentColor" stroke-width="1" opacity=".7" />
			<circle cx="32" cy="24" r="4" fill="currentColor" />
		{/if}
	</svg>
</div>

<style>
	.ship-token {
		position: relative;
		display: grid;
		place-items: center;
		width: 30px;
		height: 25px;
		color: var(--foreground);
		filter: drop-shadow(0 3px 3px rgb(0 0 0 / 65%));
		transform-style: preserve-3d;
		transform: translateZ(5px);
		transition: filter 160ms ease;
	}
	.ship-token svg { width: 100%; height: 100%; overflow: visible; }
	.ship-token.active { filter: drop-shadow(0 0 5px var(--livery)) drop-shadow(0 3px 3px rgb(0 0 0 / 65%)); }
	.ship-token.compact { width: 25px; height: 21px; }
	.ship-token.warping { animation: ship-warp var(--flight-duration) ease-in-out both; }
	.ship-token.trapped { transform: translateZ(2px) rotate(24deg) scale(.5); animation: ship-hover 2.4s ease-in-out infinite; }
	.ship-token.capturing { animation: ship-capture var(--flight-duration) ease-in both; }
	/* Arrival must win over the terminal warp/capture/trapped animations. */
	.ship-token.arriving { animation: ship-arrival 180ms ease-out; }
	.engine-trail { stroke: var(--livery); stroke-width: 3; stroke-linecap: round; opacity: .65; }
	@keyframes ship-arrival {
		0% { transform: translateZ(18px) scale(1.08); }
		55% { transform: translateZ(5px) scale(0.96); }
		100% { transform: translateZ(5px) scale(1); }
	}
	@keyframes ship-warp {
		0% { transform: translateZ(8px) rotate(0deg) scale(1); }
		35% { transform: translateZ(28px) rotate(-10deg) scale(.82); }
		70% { transform: translateZ(20px) rotate(8deg) scale(.72); }
		100% { transform: translateZ(5px) rotate(0deg) scale(1); }
	}
	@keyframes ship-capture {
		0% { transform: translateZ(20px) rotate(0deg) scale(1); }
		100% { transform: translateZ(2px) rotate(24deg) scale(.5); }
	}
	@keyframes ship-hover {
		0%, 100% { transform: translateZ(2px) rotate(18deg) scale(.5); }
		50% { transform: translateZ(7px) rotate(28deg) scale(.56); }
	}
	@media (prefers-reduced-motion: reduce) {
		.ship-token.moving, .ship-token.arriving, .ship-token.warping, .ship-token.capturing, .ship-token.trapped { animation: none; transform: translateZ(5px); }
	}
</style>
