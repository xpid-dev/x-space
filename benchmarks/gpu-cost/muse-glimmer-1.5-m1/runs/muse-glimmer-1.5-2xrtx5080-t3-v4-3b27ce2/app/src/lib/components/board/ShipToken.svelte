<script lang="ts">
	import type { HullId, Player } from "$lib/engine/types";

	let { player, position, active = false, flying = false }: {
		player: Player;
		position: number;
		active?: boolean;
		flying?: boolean;
	} = $props();

	const hull: HullId = $derived(player.hull);
</script>

<span
	class="ship-token"
	class:active
	class:flying
	style="--livery:{player.color}"
	data-player={player.id}
	data-position={position}
	data-hull={hull}
	aria-label="{player.name} ship at space {position}"
	role="img"
>
	<svg viewBox="0 0 32 32" aria-hidden="true">
		{#if hull === "vanguard"}
			<path d="M16 2 L24 22 L28 28 L20 26 L16 29 L12 26 L4 28 L8 22 Z" fill="var(--livery)" stroke="#e9eefb" stroke-width="1.2" />
			<path d="M16 8 L19 20 L16 24 L13 20 Z" fill="#0a101d" opacity="0.55" />
		{:else if hull === "cassini"}
			<circle cx="16" cy="16" r="5" fill="var(--livery)" stroke="#e9eefb" stroke-width="1.2" />
			<ellipse cx="16" cy="16" rx="14" ry="5" fill="none" stroke="var(--livery)" stroke-width="1.6" transform="rotate(-24 16 16)" />
			<path d="M16 11 L16 3 M16 3 L13 6 M16 3 L19 6" stroke="#e9eefb" stroke-width="1.4" fill="none" />
		{:else if hull === "helios"}
			<path d="M16 4 L21 18 L16 28 L11 18 Z" fill="var(--livery)" stroke="#e9eefb" stroke-width="1.2" />
			<rect x="3" y="13" width="8" height="3" fill="var(--livery)" stroke="#e9eefb" stroke-width="0.8" />
			<rect x="21" y="13" width="8" height="3" fill="var(--livery)" stroke="#e9eefb" stroke-width="0.8" />
		{:else}
			<path d="M16 3 L27 10 L27 22 L16 29 L5 22 L5 10 Z" fill="var(--livery)" stroke="#e9eefb" stroke-width="1.2" />
			<circle cx="16" cy="16" r="4.5" fill="#0a101d" stroke="#e9eefb" stroke-width="1.2" />
		{/if}
		<circle cx="16" cy="29" r="1.6" fill="#ffb84d" />
	</svg>
</span>

<style>
	.ship-token {
		display: grid;
		place-items: center;
		width: 100%;
		height: 100%;
		min-width: 20px;
		min-height: 20px;
		transition: transform 0.18s ease;
	}
	.ship-token svg { width: 92%; height: 92%; filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.7)); }
	.ship-token.active svg { filter: drop-shadow(0 0 6px var(--livery)) drop-shadow(0 2px 3px rgba(0, 0, 0, 0.7)); }
	.ship-token.flying { transform: translateZ(14px) scale(1.15); }
	@media (max-width: 640px) {
		/* Mobile 6x10 tiles dock two rows of ~16px slots. */
		.ship-token { min-width: 14px; min-height: 14px; }
	}
</style>
