<script lang="ts">
	import type { HullId } from '$lib/engine/types';

	let {
		hull,
		livery,
		callsign,
		playerId = undefined,
		position = undefined,
		active = false,
		captured = false,
		warping = false,
		hidden = false,
		class: className = '',
	}: {
		hull: HullId;
		livery: string;
		callsign: string;
		playerId?: number;
		position?: number;
		active?: boolean;
		captured?: boolean;
		warping?: boolean;
		hidden?: boolean;
		class?: string;
	} = $props();
</script>

<div
	class="ship-token {className}"
	class:active
	class:captured
	class:warping
	class:flight-hidden={hidden}
	style:color={livery}
	data-player-id={playerId}
	data-position={position}
	data-callsign={callsign}
	role="img"
	aria-hidden={hidden}
	aria-label="{callsign} · {hull} hull{position === undefined ? '' : ` · sector ${position}`}"
>
	<svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
		<path class="engine-glow" d="M25 54h14l-7 8-7-8Z" fill="currentColor" opacity=".35" />
		{#if hull === 'vanguard'}
			<path d="M32 3 59 51 40 44 32 61 24 44 5 51 32 3Z" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
			<path d="m32 12 9 27-9-5-9 5 9-27Z" fill="#0a101d" stroke="currentColor" stroke-width="1.5" />
			<path d="M32 17v17" stroke="currentColor" stroke-width="2" />
		{:else if hull === 'cassini'}
			<path d="M25 23h14v25H25z" fill="currentColor" stroke="currentColor" stroke-width="1.5" />
			<path d="M12 12c12-8 28-8 40 0-4 14-36 14-40 0Z" fill="#0a101d" stroke="currentColor" stroke-width="2" />
			<path d="M32 12v28M18 15l14 8 14-8M32 48v10" stroke="currentColor" stroke-width="2" />
			<circle cx="32" cy="20" r="3" fill="currentColor" />
		{:else if hull === 'helios'}
			<path d="M18 8h9v42h-9zM37 8h9v42h-9z" fill="currentColor" stroke="currentColor" stroke-width="1.5" />
			<path d="m27 20 5-8 5 8v25l-5 8-5-8V20Z" fill="#0a101d" stroke="currentColor" stroke-width="2" />
			<path d="M32 17v29M18 18h9M37 18h9" stroke="currentColor" stroke-width="2" />
		{:else}
			<path d="m32 4 22 12v27L32 60 10 43V16L32 4Z" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
			<path d="m32 13 13 8v19l-13 10-13-10V21l13-8Z" fill="#0a101d" stroke="currentColor" stroke-width="2" />
			<path d="M32 18v25M20 25h24" stroke="currentColor" stroke-width="2" />
		{/if}
		<path d="M20 57h24" stroke="currentColor" stroke-width="2" stroke-linecap="round" opacity=".8" />
	</svg>
</div>

<style>
	.ship-token {
		position: relative;
		display: grid;
		place-items: center;
		width: 100%;
		height: 100%;
		min-width: 12px;
		min-height: 12px;
		filter: drop-shadow(0 3px 3px rgb(0 0 0 / 65%));
		transform-style: preserve-3d;
		transition: transform 160ms ease, filter 160ms ease;
	}
	.ship-token svg {
		width: 100%;
		height: 100%;
		overflow: visible;
	}
	.ship-token.active {
		filter: drop-shadow(0 0 5px currentColor) drop-shadow(0 3px 3px rgb(0 0 0 / 65%));
	}
	.ship-token.captured {
		animation: captured-hover 1.8s ease-in-out infinite;
	}
	.ship-token.warping {
		animation: warp-compress 750ms ease-in both;
	}
	.ship-token.flight-hidden { opacity: 0; }
	@keyframes captured-hover {
		0%, 100% { transform: translateZ(5px) rotate(-5deg); }
		50% { transform: translateZ(12px) rotate(5deg); }
	}
	@keyframes warp-compress {
		0% { transform: translateZ(0) scale(1); opacity: 1; }
		35% { transform: translateZ(28px) scale(.35) rotate(25deg); opacity: .9; }
		100% { transform: translateZ(0) scale(1); opacity: 1; }
	}
	@media (prefers-reduced-motion: reduce) {
		.ship-token, .ship-token.captured, .ship-token.warping {
			animation: none;
			transition: none;
			transform: none;
		}
	}
</style>
