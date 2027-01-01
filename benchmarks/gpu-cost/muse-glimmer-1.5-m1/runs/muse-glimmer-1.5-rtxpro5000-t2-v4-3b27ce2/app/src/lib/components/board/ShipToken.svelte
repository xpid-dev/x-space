<script lang="ts">
	import type { Player } from "$lib/engine/types";

	let { player, space, compact = false }: { player: Player; space: number; compact?: boolean } = $props();
</script>

<span
	class="ship-token"
	role="img"
	aria-label={`${player.name} ship on space ${space}`}
	data-player-id={player.id}
	data-space={space}
	data-display-space={space}
	style="--livery: {player.color}; width: {compact ? 11 : 24}px; height: {compact ? 11 : 24}px;"
>
	<svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
		{#if player.hull === "vanguard"}
			<path d="M12 2 L20 21 L12 17 L4 21 Z" fill="var(--livery)" stroke="#060a13" stroke-width="1.2" />
			<path d="M12 2 L15.5 15 L12 13.5 L8.5 15 Z" fill="#e9eefb" opacity="0.85" />
		{:else if player.hull === "cassini"}
			<circle cx="12" cy="12" r="3.4" fill="var(--livery)" stroke="#060a13" stroke-width="1.2" />
			<path d="M12 2.5 C17 6 17 12 12 15.5 C7 12 7 6 12 2.5 Z" fill="none" stroke="var(--livery)" stroke-width="1.6" />
			<path d="M12 15.5 L12 21 M12 21 L8 18 M12 21 L16 18" stroke="var(--livery)" stroke-width="1.4" stroke-linecap="round" />
		{:else if player.hull === "helios"}
			<rect x="4" y="10.5" width="16" height="3" rx="1.5" fill="var(--livery)" stroke="#060a13" stroke-width="1" />
			<path d="M12 3 L14.5 10.5 L9.5 10.5 Z" fill="#e9eefb" stroke="#060a13" stroke-width="1" />
			<circle cx="6" cy="12" r="1.6" fill="#ffb84d" /><circle cx="18" cy="12" r="1.6" fill="#ffb84d" />
		{:else}
			<path d="M12 2.5 L20 7.5 L20 16.5 L12 21.5 L4 16.5 L4 7.5 Z" fill="var(--livery)" stroke="#060a13" stroke-width="1.2" />
			<path d="M12 7 L16.5 10 L16.5 14 L12 17 L7.5 14 L7.5 10 Z" fill="#060a13" opacity="0.55" />
			<circle cx="12" cy="12" r="1.8" fill="#e9eefb" />
		{/if}
	</svg>
</span>

<style>
	.ship-token {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border-radius: 9999px;
		background: color-mix(in srgb, var(--livery) 22%, #060a13);
		border: 1px solid var(--livery);
		box-shadow: 0 2px 6px rgba(0, 0, 0, 0.65), inset 0 1px 0 rgba(233, 238, 251, 0.25);
		animation: hop-in 0.18s ease-out;
	}
	.ship-token svg { width: 86%; height: 86%; }
	@keyframes hop-in {
		from { transform: translateY(-7px) scale(1.15); filter: drop-shadow(0 6px 6px rgba(0,0,0,0.7)); }
		to { transform: translateY(0) scale(1); }
	}
	@media (prefers-reduced-motion: reduce) { .ship-token { animation: none; } }
</style>
