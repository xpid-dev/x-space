<script lang="ts">
	import type { Hull, SpaceIndex } from '$lib/engine/types';

	let {
		hull,
		color,
		label = '',
		playerId,
		position,
		settled = true,
		trapped = false,
		large = false,
	}: {
		hull: Hull;
		color: string;
		label?: string;
		playerId?: number;
		position?: SpaceIndex;
		settled?: boolean;
		trapped?: boolean;
		large?: boolean;
	} = $props();
</script>

<div
	class="ship-token"
	class:large
	class:trapped
	style={`--livery: ${color}`}
	data-player-token={playerId}
	data-space={position}
	data-settled={settled}
	data-trapped={trapped}
	role="img"
	aria-label={label ? `${label} · ${hull} hull` : undefined}
>
	<svg viewBox="0 0 48 48" aria-hidden="true">
		<g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round">
			{#if hull === 'vanguard'}
				<path d="M24 3 42 39 29 32 24 45 19 32 6 39Z" fill="currentColor" fill-opacity=".16" />
				<path d="m24 8 5 20-5 7-5-7Z" fill="currentColor" fill-opacity=".32" />
				<path d="m8 36 11-5m21 5-11-5M24 12v17" opacity=".8" />
			{:else if hull === 'cassini'}
				<path d="M15 18h18l4 17H11Z" fill="currentColor" fill-opacity=".16" />
				<path d="M12 17c2-9 22-9 24 0-5 5-19 5-24 0Z" fill="currentColor" fill-opacity=".22" />
				<path d="M24 12v25M17 23h14M8 25H3m42 0h5" />
				<circle cx="24" cy="27" r="4" fill="currentColor" fill-opacity=".35" />
			{:else if hull === 'helios'}
				<path d="M24 5 31 18 29 40 24 45 19 40 17 18Z" fill="currentColor" fill-opacity=".2" />
				<path d="M13 13 7 35l5 5 7-20m16-7 6 22-5 5-7-20" fill="currentColor" fill-opacity=".14" />
				<path d="M24 10v27M18 20h12M10 29l5-3m23 3-5-3" />
				<path d="M8 39h7m18 0h7" stroke-width="2.5" />
			{:else}
				<path d="m24 4 15 9v20l-15 11L9 33V13Z" fill="currentColor" fill-opacity=".18" />
				<path d="m24 9 10 7v15l-10 8-10-8V16Z" fill="currentColor" fill-opacity=".25" />
				<path d="M9 16 3 21v12l6 3m30-20 6 5v12l-6 3M24 12v24M15 22h18" />
				<path d="m18 34 6 5 6-5" />
			{/if}
		</g>
		<path d="M20 43h8" stroke="currentColor" stroke-width="2" stroke-linecap="round" opacity=".9" />
	</svg>
</div>

<style>
	.ship-token {
		display: inline-flex;
		width: 21px;
		height: 21px;
		color: var(--livery);
		transform-style: preserve-3d;
		filter: drop-shadow(0 3px 3px rgb(0 0 0 / 65%));
		pointer-events: none;
	}
	.ship-token.large {
		width: 64px;
		height: 64px;
	}
	.ship-token.trapped {
		animation: trapped-hover 4s ease-in-out infinite;
	}
	@keyframes trapped-hover {
		0%, 100% { transform: translateZ(4px) rotateX(18deg) rotateZ(-8deg); }
		50% { transform: translateZ(10px) rotateX(24deg) rotateZ(8deg); }
	}
	.ship-token svg {
		width: 100%;
		height: 100%;
		overflow: visible;
	}
	@media (prefers-reduced-motion: reduce) {
		.ship-token.trapped { animation: none; transform: none; }
	}
</style>
