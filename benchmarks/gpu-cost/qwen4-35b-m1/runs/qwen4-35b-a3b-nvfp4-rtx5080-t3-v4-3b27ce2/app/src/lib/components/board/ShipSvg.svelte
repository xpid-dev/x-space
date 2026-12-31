<script lang="ts">
	import type { HullId } from './fleet';

	let { hull, color }: { hull: HullId; color: string } = $props();
</script>

<svg
	viewBox="0 0 32 32"
	fill="none"
	stroke={color}
	stroke-width="1.7"
	stroke-linecap="round"
	stroke-linejoin="round"
	class="ship-svg"
	aria-hidden="true"
>
	{#if hull === 'vanguard'}
		<!-- Delta-wing interceptor -->
		<path d="M16 3l7 22-7-4-7 4z" fill="rgba(6,10,19,0.72)" />
		<path d="M16 3v18" opacity="0.65" />
		<circle cx="16" cy="12" r="1.8" fill={color} stroke="none" />
		<path d="M13.4 27.6L16 24l2.6 3.6" opacity="0.9" />
	{:else if hull === 'cassini'}
		<!-- Dish-array deep-space probe -->
		<circle cx="16" cy="11" r="7" fill="rgba(6,10,19,0.72)" />
		<path d="M16 4v14M9.6 8.2c3.6 2.4 9.2 2.4 12.8 0" opacity="0.7" />
		<circle cx="16" cy="11" r="1.7" fill={color} stroke="none" />
		<path d="M16 18v7M12 29l4-4 4 4" />
		<path d="M8 25h16" opacity="0.55" />
	{:else if hull === 'helios'}
		<!-- Twin-nacelle solar clipper -->
		<path d="M16 6l3 8h-6z" fill="rgba(6,10,19,0.72)" />
		<rect x="6" y="13" width="5" height="12" rx="2.4" fill="rgba(6,10,19,0.72)" />
		<rect x="21" y="13" width="5" height="12" rx="2.4" fill="rgba(6,10,19,0.72)" />
		<path d="M11 17h10M11 21h10" opacity="0.7" />
		<path d="M8.5 27.5v2M23.5 27.5v2" opacity="0.9" />
	{:else}
		<!-- Aegis armored hexagonal cruiser -->
		<path d="M16 3l10 6v12l-10 6-10-6V9z" fill="rgba(6,10,19,0.72)" />
		<path d="M16 8l5.5 3.3v6.4L16 21l-5.5-3.3v-6.4z" opacity="0.75" />
		<circle cx="16" cy="15" r="1.8" fill={color} stroke="none" />
		<path d="M16 21v6" opacity="0.8" />
	{/if}
</svg>

<style>
	.ship-svg {
		display: block;
		width: 100%;
		height: 100%;
		filter: drop-shadow(0 0 3px rgba(0, 0, 0, 0.8));
	}
</style>