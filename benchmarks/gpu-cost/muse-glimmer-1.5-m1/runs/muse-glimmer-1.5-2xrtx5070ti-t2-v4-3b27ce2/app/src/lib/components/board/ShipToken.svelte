<script lang="ts">
	import type { Player } from "$lib/engine/types";

	let { player, active = false }: { player: Player; active?: boolean } = $props();
</script>

<span
	class="ship-token {active ? 'ship-token--active' : ''}"
	role="img"
	data-testid="ship-{player.id}"
	data-player={player.id}
	data-position={player.position}
	aria-label="{player.name} ship"
	style="color: {player.color}"
>
	<svg viewBox="0 0 40 32" class="h-full w-full" aria-hidden="true">
		{#if player.hull === "Vanguard"}
			<path d="M20 3 34 27 22 22H18L6 27Z" fill={player.color} stroke="#060a13" stroke-width="1.4" stroke-linejoin="round" />
			<circle cx="20" cy="17" r="3" fill="#060a13" opacity="0.55" />
		{:else if player.hull === "Cassini"}
			<path d="M14 16 28 16 24 24H18Z" fill={player.color} stroke="#060a13" stroke-width="1.4" stroke-linejoin="round" />
			<circle cx="15" cy="11" r="6" fill="none" stroke={player.color} stroke-width="2" />
			<path d="M15 11 8 4M15 11 22 4" stroke={player.color} stroke-width="1.4" />
		{:else if player.hull === "Helios"}
			<path d="M6 14 34 14 30 22H10Z" fill={player.color} stroke="#060a13" stroke-width="1.4" stroke-linejoin="round" />
			<circle cx="13" cy="12" r="3.4" fill="#060a13" opacity="0.55" />
			<circle cx="27" cy="12" r="3.4" fill="#060a13" opacity="0.55" />
		{:else}
			<path d="M20 3 34 11 30 27 10 27 6 11Z" fill={player.color} stroke="#060a13" stroke-width="1.4" stroke-linejoin="round" />
			<circle cx="20" cy="15" r="4.4" fill="#060a13" opacity="0.55" />
		{/if}
	</svg>
</span>
