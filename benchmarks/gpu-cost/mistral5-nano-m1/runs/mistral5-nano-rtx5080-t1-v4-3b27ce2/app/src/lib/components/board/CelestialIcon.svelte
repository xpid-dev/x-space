<script lang="ts">
	import type { Space } from '$lib/engine/types';

	let { space }: { space: Space } = $props();
</script>

<svg class="celestial-icon" viewBox="0 0 32 32" aria-hidden="true">
	{#if space.sector === 'earth'}
		<circle cx="16" cy="16" r="9" />
		<path d="M8 14 Q16 7 24 14 M9 20 Q16 25 23 20 M16 7 L16 25" />
		<ellipse cx="16" cy="16" rx="14" ry="5" transform="rotate(-18 16 16)" />
	{:else if space.sector === 'wormhole'}
		<ellipse cx="16" cy="16" rx="12" ry="7" transform="rotate(35 16 16)" />
		<ellipse cx="16" cy="16" rx="12" ry="7" transform="rotate(-35 16 16)" />
		<circle cx="16" cy="16" r="3" />
	{:else if space.sector === 'black-hole'}
		<circle cx="16" cy="16" r="5" class="icon-fill" />
		<ellipse cx="16" cy="16" rx="14" ry="5" transform="rotate(-20 16 16)" />
		<path d="M4 12 Q16 2 28 12 M4 21 Q16 30 28 21" />
	{:else if space.sector === 'galaxy'}
		<path d="M16 16 C16 8 27 8 27 16 C27 27 10 29 5 18 C-1 5 20 -2 28 7" />
		<circle cx="16" cy="16" r="2" class="icon-fill" />
	{:else if space.sector === 'anomaly'}
		<path d="M16 2 L19 12 L30 16 L19 20 L16 30 L12 20 L2 16 L12 12 Z" />
		<circle cx="16" cy="16" r="3" />
	{:else if space.sector === 'subspace'}
		<path d="M5 23 Q16 4 27 23 M8 23 L24 23 M16 10 L16 27 M11 27 L21 27" />
		<circle cx="16" cy="10" r="2" class="icon-fill" />
	{:else}
		<circle cx="16" cy="16" r="9" />
		{#if space.sector === 'ringed-sector'}
			<ellipse cx="16" cy="16" rx="14" ry="4" transform="rotate(-18 16 16)" />
		{:else if space.sector === 'home-orbit'}
			<circle cx="12" cy="13" r="2" />
			<circle cx="20" cy="19" r="1.5" />
			<path d="M7 19 Q16 25 25 18" />
		{:else}
			<path d="M9 12 Q16 7 23 12 M10 21 Q16 25 22 20" />
		{/if}
	{/if}
</svg>

<style>
	.celestial-icon {
		width: 20px;
		height: 20px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.35;
		stroke-linecap: round;
		stroke-linejoin: round;
		flex: none;
	}
	.icon-fill {
		fill: currentColor;
	}
</style>
