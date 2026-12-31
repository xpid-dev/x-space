<script lang="ts">
	import type { Livery, Player } from '$lib/engine/types';
	import { shouldRestInOrbit } from './effects';

	const liveries: Record<Livery, string> = {
		ion: '#4be1ff',
		mint: '#4fe3a5',
		amber: '#ffb84d',
		violet: '#8f7bff',
	};

	let {
		player,
		position,
		active = false,
		moving = false,
		arriving = false,
		effect = null,
		effectDuration = 300,
		trackPosition = true,
		compact = false,
	}: {
		player: Player;
		position: number;
		active?: boolean;
		moving?: boolean;
		arriving?: boolean;
		effect?: 'warp' | 'capture' | null;
		effectDuration?: number;
		trackPosition?: boolean;
		compact?: boolean;
	} = $props();
</script>

<div
	class="ship-token"
	class:active
	class:moving
	class:arriving
	class:compact
	class:warp={effect === 'warp'}
	class:capture={effect === 'capture'}
	class:trapped={shouldRestInOrbit(player) && !compact}
	data-player={player.id}
	data-space={trackPosition ? position : undefined}
	style={`--livery:${liveries[player.livery]};--slot-column:${(player.id % 2) + 1};--slot-row:${Math.floor(player.id / 2) + 1};--effect-duration:${effectDuration}ms`}
>
	<svg viewBox="0 0 40 40" role="img" aria-label={`${player.callsign} ${player.hull} starship`}>
		<title>{player.callsign} · {player.hull}</title>
		{#if player.hull === 'vanguard'}
			<path d="M20 3 27 16 37 31 23 27 20 37 17 27 3 31 13 16Z" fill="currentColor" opacity=".95" />
			<path d="m20 8 4 12-4 5-4-5Z" fill="#e9eefb" opacity=".85" />
			<path d="M7 29h7M26 29h7" stroke="currentColor" stroke-width="2" />
		{:else if player.hull === 'cassini'}
			<path d="M20 5v25M10 12h20M13 8l14 16M27 8 13 24" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" />
			<path d="M8 13c2-7 22-7 24 0-5 5-19 5-24 0Z" fill="currentColor" opacity=".85" />
			<circle cx="20" cy="31" r="5" fill="currentColor" />
			<path d="M20 36v3" stroke="#e9eefb" stroke-width="2" />
		{:else if player.hull === 'helios'}
			<path d="M15 5h10l4 24-9 7-9-7Z" fill="currentColor" opacity=".9" />
			<path d="M8 12h7v18H8zM25 12h7v18h-7z" fill="currentColor" />
			<path d="M17 10h6v17h-6z" fill="#e9eefb" opacity=".7" />
			<path d="M10 34v3M30 34v3" stroke="currentColor" stroke-width="3" stroke-linecap="round" />
		{:else}
			<path d="m20 3 14 8v17l-14 9-14-9V11Z" fill="currentColor" opacity=".9" />
			<path d="m20 8 9 6v12l-9 6-9-6V14Z" fill="#111b2f" stroke="#e9eefb" stroke-width="1.5" />
			<path d="M20 12v15M13 17h14" stroke="currentColor" stroke-width="2" />
		{/if}
	</svg>
</div>

<style>
	.ship-token {
		position: relative;
		z-index: 2;
		display: grid;
		grid-column: var(--slot-column);
		grid-row: var(--slot-row);
		place-items: center;
		width: 100%;
		height: 100%;
		min-width: 0;
		min-height: 0;
		color: var(--livery);
		filter: drop-shadow(0 3px 3px rgb(0 0 0 / 65%));
		transform-style: preserve-3d;
	}

	.ship-token svg {
		display: block;
		width: 100%;
		height: 100%;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
	}

	.ship-token.active {
		filter: drop-shadow(0 0 5px var(--livery)) drop-shadow(0 3px 3px rgb(0 0 0 / 65%));
	}

	.ship-token.moving {
		animation: ship-hop 160ms ease-in-out both;
	}

	.ship-token.arriving {
		animation: ship-arrival 200ms ease-out both;
	}

	.ship-token.warp {
		animation: ship-warp var(--effect-duration, 300ms) ease-in both;
	}

	.ship-token.capture {
		animation: ship-capture var(--effect-duration, 260ms) ease-in both;
	}

	.ship-token.compact {
		display: block;
		width: 30px;
		height: 30px;
		flex: 0 0 30px;
	}

	.ship-token.trapped:not(.moving):not(.warp):not(.capture) svg {
		animation: trapped-hover 2.4s ease-in-out infinite;
	}

	.ship-token.trapped:not(.moving):not(.warp):not(.capture)::after {
		position: absolute;
		inset: 12%;
		border: 1px solid var(--signal-crimson);
		border-radius: 50%;
		content: '';
		opacity: .65;
		pointer-events: none;
		transform: rotateX(60deg) rotateZ(-20deg);
		animation: trapped-ring 2.4s ease-in-out infinite;
	}

	@keyframes ship-hop {
		0% { transform: translateZ(0) rotate(0deg); }
		45% { transform: translateZ(18px) rotate(-7deg) scale(1.12); }
		100% { transform: translateZ(0) rotate(0deg) scale(1); }
	}

	@keyframes ship-arrival {
		0% { transform: translateZ(8px) scale(1.18); }
		100% { transform: translateZ(0) scale(1); }
	}

	@keyframes ship-warp {
		0% { transform: translateZ(0) scale(1); opacity: 1; }
		45% { transform: translateZ(35px) scale(.35) rotate(160deg); opacity: .3; }
		100% { transform: translateZ(0) scale(1) rotate(360deg); opacity: 1; }
	}

	@keyframes ship-capture {
		0% { transform: translateZ(0) rotate(0); }
		100% { transform: translateZ(-12px) rotate(220deg) scale(.65); }
	}

	@keyframes trapped-hover {
		0%, 100% { transform: translateZ(-5px) rotateX(52deg) rotateZ(-18deg) scale(.78); }
		50% { transform: translateZ(2px) rotateX(58deg) rotateZ(-12deg) scale(.82); }
	}

	@keyframes trapped-ring {
		0%, 100% { opacity: .35; transform: rotateX(60deg) rotateZ(-20deg) scale(.9); }
		50% { opacity: .8; transform: rotateX(60deg) rotateZ(-20deg) scale(1.08); }
	}

	@media (prefers-reduced-motion: reduce) {
		.ship-token.trapped svg,
		.ship-token.trapped::after { animation: none; transform: none; }
	}
</style>
