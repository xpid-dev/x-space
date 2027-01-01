<script lang="ts">
	import type { Player } from '$lib/engine/types.js';

	let { player, space, active = false }: { player: Player; space: number; active?: boolean } = $props();

	const kind = $derived(
		player.id === 'vanguard' ? 'vanguard' : player.id === 'cassini' ? 'cassini' : player.id === 'helios' ? 'helios' : 'aegis',
	);
</script>

<div
	class="ship-token flex items-center justify-center rounded-full border p-0 transition-transform duration-150 hover:-translate-y-0.5 sm:p-[2px]"
	class:active
	style="--livery: {player.color}; border-color: var(--livery); background: color-mix(in srgb, var(--livery) 18%, #0a101d); box-shadow: {active ? '0 0 10px color-mix(in srgb, var(--livery) 70%, transparent)' : '0 2px 6px rgba(0,0,0,0.6)'};"
	data-player={player.id}
	data-space={space}
	role="img"
	aria-label="{player.name} ship at Sector {String(space).padStart(2, '0')}"
	title="{player.name} — {player.hull}"
>
	<svg viewBox="0 0 32 32" class="h-4 w-4 sm:h-7 sm:w-7" aria-hidden="true">
		{#if kind === 'vanguard'}
			<polygon points="16,2 29,27 16,20 3,27" fill={player.color} stroke="#060a13" stroke-width="1.5" />
			<polygon points="16,7 22,24 16,20 10,24" fill="#e9eefb" opacity="0.85" />
		{:else if kind === 'cassini'}
			<circle cx="16" cy="16" r="5" fill={player.color} stroke="#060a13" stroke-width="1.5" />
			<ellipse cx="16" cy="9" rx="9" ry="4" fill="none" stroke={player.color} stroke-width="2" transform="rotate(-18 16 9)" />
			<line x1="16" y1="12" x2="16" y2="21" stroke={player.color} stroke-width="2" />
			<polygon points="16,29 20,21 12,21" fill={player.color} stroke="#060a13" stroke-width="1" />
		{:else if kind === 'helios'}
			<rect x="13" y="4" width="6" height="24" rx="3" fill={player.color} stroke="#060a13" stroke-width="1.5" />
			<rect x="4" y="10" width="5" height="12" rx="2.5" fill={player.color} stroke="#060a13" stroke-width="1.2" />
			<rect x="23" y="10" width="5" height="12" rx="2.5" fill={player.color} stroke="#060a13" stroke-width="1.2" />
			<circle cx="16" cy="12" r="3" fill="#e9eefb" />
		{:else}
			<polygon points="16,2 28,9 28,23 16,30 4,23 4,9" fill={player.color} stroke="#060a13" stroke-width="1.5" />
			<polygon points="16,9 22,12.5 22,19.5 16,23 10,19.5 10,12.5" fill="#060a13" opacity="0.35" />
			<circle cx="16" cy="16" r="3" fill="#e9eefb" />
		{/if}
	</svg>
</div>

<style>
	.ship-token.active {
		outline: 2px solid var(--livery);
		outline-offset: 1px;
	}
</style>
