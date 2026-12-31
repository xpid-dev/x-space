<script lang="ts">
	import { gameUi } from '$lib/stores/game.svelte';
	import { cellCenterPercent } from './geometry';
	import ShipToken from './ShipToken.svelte';

	let liftRef = $state<HTMLDivElement | null>(null);

	const flight = $derived(gameUi.flight);
	const player = $derived(
		flight ? (gameUi.game?.players.find((p) => p.id === flight.playerId) ?? null) : null
	);
	const center = $derived(
		flight ? cellCenterPercent(gameUi.geometry, flight.to) : null
	);

	// Re-run the hop lift animation on every choreography beat.
	$effect(() => {
		const f = flight;
		const lift = liftRef;
		if (!f || !lift || f.kind === 'idle' || f.durationMs <= 0 || gameUi.reducedMotion) return;
		const dc = f.to.col - f.from.col;
		const dr = f.to.row - f.from.row;
		const bankDeg = Math.max(-16, Math.min(16, dc * 9 - dr * 5));
		const anim = lift.animate(
			[
				{ transform: 'translateZ(0px) scale(1) rotate(0deg)', offset: 0 },
				{
					transform: `translateZ(24px) scale(1.16) rotate(${bankDeg}deg)`,
					offset: 0.5,
					boxShadow: '0 18px 22px rgba(0, 0, 0, 0.55)'
				},
				{ transform: 'translateZ(0px) scale(1) rotate(0deg)', offset: 1 }
			],
			{ duration: f.durationMs, easing: 'cubic-bezier(0.3, 0.1, 0.2, 1)' }
		);
		return () => anim.cancel();
	});
</script>

{#if flight && player && center}
	<div
		class="flight-token {flight.kind === 'warp' ? 'flight-warp' : ''}"
		data-player-id={flight.playerId}
		data-flying="true"
		style="left: {center.left}%; top: {center.top}%; --warp-ms: {flight.durationMs}ms; transition: left {flight.durationMs}ms cubic-bezier(0.45, 0.05, 0.25, 1), top {flight.durationMs}ms cubic-bezier(0.45, 0.05, 0.25, 1);"
	>
		<div
			bind:this={liftRef}
			class="flight-lift {flight.kind === 'warp' ? 'warp-streak' : ''}"
			style="--livery: {player.livery}"
		>
			<div class="ship-box">
				<ShipToken hull={player.hull} color={player.livery} />
			</div>
		</div>
		<div class="flight-shadow" aria-hidden="true"></div>
	</div>
{/if}

<style>
	.flight-token {
		position: absolute;
		width: clamp(22px, 4.2vmin, 40px);
		aspect-ratio: 1;
		transform: translate(-50%, -50%);
		z-index: 30;
		pointer-events: none;
		perspective: 420px;
	}
	.flight-lift {
		width: 100%;
		height: 100%;
		transform-style: preserve-3d;
		filter: drop-shadow(0 0 6px rgba(75, 225, 255, 0.35));
	}
	.ship-box {
		width: 100%;
		height: 100%;
	}
	.ship-box :global(svg) {
		width: 100%;
		height: 100%;
	}
	.flight-shadow {
		position: absolute;
		left: 50%;
		bottom: -14%;
		width: 70%;
		height: 22%;
		transform: translateX(-50%);
		border-radius: 9999px;
		background: radial-gradient(closest-side, rgba(0, 0, 0, 0.6), transparent);
	}
</style>