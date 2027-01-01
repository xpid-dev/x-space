<script lang="ts">
	import type { Player } from '$lib/engine/types';

	let {
		player,
		displayPosition,
		settled = true,
		flying = false,
		trapped = false,
	}: {
		player: Player;
		displayPosition?: number;
		settled?: boolean;
		flying?: boolean;
		trapped?: boolean;
	} = $props();
</script>

<div
	class="ship-token {flying ? 'flying' : ''} {trapped ? 'trapped' : ''}"
	data-player-id={player.id}
	data-position={displayPosition ?? player.position}
	data-settled={String(settled)}
	data-in-black-hole={String(trapped)}
	role="img"
	aria-label="{player.callsign} ship at space {player.position}"
>
	<svg viewBox="0 0 40 40" class="h-full w-full drop-shadow-[0_2px_3px_rgba(0,0,0,0.7)]" aria-hidden="true">
		{#if player.hull === 'vanguard'}
			<polygon points="20,3 30,33 20,26 10,33" fill={player.color} stroke="#e9eefb" stroke-width="1.4" stroke-linejoin="round" />
			<circle cx="20" cy="20" r="3" fill="#03121a" />
		{:else if player.hull === 'cassini'}
			<ellipse cx="20" cy="20" rx="17" ry="6" fill="none" stroke={player.color} stroke-width="2.4" transform="rotate(-24 20 20)" />
			<polygon points="20,5 26,28 20,23 14,28" fill={player.color} stroke="#e9eefb" stroke-width="1.4" stroke-linejoin="round" />
		{:else if player.hull === 'helios'}
			<path d="M20 3 L24 17 L36 20 L24 23 L20 37 L16 23 L4 20 L16 17 Z" fill={player.color} stroke="#e9eefb" stroke-width="1.4" stroke-linejoin="round" />
			<circle cx="20" cy="20" r="4" fill="#03121a" />
		{:else}
			<path d="M20 4 L33 13 L30 32 L20 37 L10 32 L7 13 Z" fill={player.color} stroke="#e9eefb" stroke-width="1.4" stroke-linejoin="round" />
			<path d="M20 11 L26 17 L20 30 L14 17 Z" fill="#03121a" opacity="0.55" />
		{/if}
		<circle cx="20" cy="31" r="2" fill="#fff" opacity="0.9" />
	</svg>
</div>

<style>
	.ship-token {
		display: grid;
		place-items: center;
		width: 100%;
		height: 100%;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
		padding: 2px;
		transition: transform 160ms ease;
	}
	.ship-token.flying {
		transform: translateY(-8px) scale(1.15) rotate(-6deg);
		filter: drop-shadow(0 8px 6px rgba(75, 225, 255, 0.45));
	}
	.ship-token.trapped {
		border-radius: 9999px;
		box-shadow: inset 0 0 0 2px var(--signal-crimson);
	}
	@media (prefers-reduced-motion: reduce) {
		.ship-token.flying {
			transform: none;
		}
	}
</style>
