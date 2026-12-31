<script lang="ts">
	/**
	 * Bespoke fleet ship silhouettes (DESIGN-BRIEF §4) — stroke-consistent
	 * inline SVG, tinted with the commander's livery color. No emoji, no
	 * unlabeled circles. Art faces "up"; the token wrapper rotates it toward
	 * the heading of travel.
	 */
	import type { HullId } from '$lib/view/fleet';

	let {
		hull,
		livery,
	}: {
		hull: HullId;
		livery: string;
	} = $props();

	const fill = $derived(`color-mix(in srgb, ${livery} 18%, transparent)`);
</script>

<svg
	width="100%"
	height="100%"
	viewBox="0 0 24 24"
	fill="none"
	role="img"
	aria-label={`${hull} hull silhouette`}
	style:--hull={livery}
>
	{#if hull === 'vanguard'}
		<!-- Delta-wing interceptor -->
		<path d="M12 2.5 L19.5 20 L12 16.2 L4.5 20 Z" {fill} stroke={livery} stroke-width="1.4" stroke-linejoin="round" />
		<path d="M12 6.5 L14.2 13 L12 12 L9.8 13 Z" stroke="rgba(233,238,251,0.55)" stroke-width="1" stroke-linejoin="round" />
		<circle cx="12" cy="19" r="1.1" fill={livery} opacity="0.9" />
	{:else if hull === 'cassini'}
		<!-- Dish-array deep-space probe -->
		<circle cx="12" cy="8" r="5.2" {fill} stroke={livery} stroke-width="1.4" />
		<path d="M8.4 6.2 A5.2 5.2 0 0 1 15.6 6.2" stroke="rgba(233,238,251,0.55)" stroke-width="1" />
		<circle cx="12" cy="8" r="1.3" fill={livery} />
		<path d="M12 13.2 L12 16.5 M8 16.5 L16 16.5" stroke={livery} stroke-width="1.4" stroke-linecap="round" />
		<rect x="9.6" y="17.5" width="4.8" height="3.6" rx="0.8" {fill} stroke={livery} stroke-width="1.2" />
		<circle cx="12" cy="21.6" r="0.9" fill={livery} opacity="0.9" />
	{:else if hull === 'helios'}
		<!-- Twin-nacelle solar clipper -->
		<rect x="4.6" y="3.5" width="3.4" height="13" rx="1.7" {fill} stroke={livery} stroke-width="1.4" />
		<rect x="16" y="3.5" width="3.4" height="13" rx="1.7" {fill} stroke={livery} stroke-width="1.4" />
		<path d="M8 9.5 L16 9.5" stroke={livery} stroke-width="1.4" stroke-linecap="round" />
		<path d="M6.3 5.5 L6.3 14 M17.7 5.5 L17.7 14" stroke="rgba(233,238,251,0.5)" stroke-width="1" stroke-linecap="round" />
		<path d="M6.3 18.5 L6.3 20.5 M17.7 18.5 L17.7 20.5" stroke={livery} stroke-width="1.4" stroke-linecap="round" opacity="0.9" />
	{:else}
		<!-- Armored hexagonal cruiser -->
		<path d="M12 2.2 L20.2 6.8 L20.2 16.4 L12 21.4 L3.8 16.4 L3.8 6.8 Z" {fill} stroke={livery} stroke-width="1.4" stroke-linejoin="round" />
		<path d="M12 6.4 L16.4 9 L16.4 14.4 L12 17 L7.6 14.4 L7.6 9 Z" stroke="rgba(233,238,251,0.5)" stroke-width="1" stroke-linejoin="round" />
		<circle cx="12" cy="11.8" r="1.5" fill={livery} />
		<circle cx="12" cy="19.6" r="0.9" fill={livery} opacity="0.9" />
	{/if}
</svg>