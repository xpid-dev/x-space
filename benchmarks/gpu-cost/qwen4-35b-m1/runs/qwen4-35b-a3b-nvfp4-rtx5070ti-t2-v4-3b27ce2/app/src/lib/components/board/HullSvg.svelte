<script lang="ts">
	import type { ShipId } from "$lib/engine/types";

	/**
	 * Bespoke fleet hull silhouettes (docs/DESIGN-BRIEF.md §4) — stroke-
	 * consistent inline SVG, tinted with the commander's livery color.
	 * No emoji, no unlabeled circles.
	 */
	let {
		shipId,
		livery,
		class: className,
	}: {
		shipId: ShipId;
		livery: string;
		class?: string;
	} = $props();

	const specular = "rgba(233, 238, 251, 0.34)";
	const rim = "rgba(233, 238, 251, 0.55)";
</script>

<svg
	viewBox="0 0 24 24"
	class={className}
	width="100%"
	height="100%"
	role="img"
	aria-hidden="true"
	style="--livery: {livery}"
>
	{#if shipId === "vanguard"}
		<!-- Vanguard: delta-wing interceptor -->
		<path d="M12 1.8 L20.6 19.4 L12 14.6 L3.4 19.4 Z" fill="var(--livery)" stroke={rim} stroke-width="1" stroke-linejoin="round" />
		<path d="M12 1.8 L12 14.6" stroke={specular} stroke-width="0.8" />
		<circle cx="12" cy="8.6" r="1.7" fill="#060a13" stroke={specular} stroke-width="0.8" />
		<path d="M8.2 16.4 L10 15.4 M15.8 16.4 L14 15.4" stroke={specular} stroke-width="1" stroke-linecap="round" />
	{:else if shipId === "cassini"}
		<!-- Cassini: dish-array deep-space probe -->
		<circle cx="12" cy="8.2" r="5.4" fill="var(--livery)" stroke={rim} stroke-width="1" />
		<path d="M7.4 6.4 A5.4 5.4 0 0 1 15.6 5.6" fill="none" stroke={specular} stroke-width="1" stroke-linecap="round" />
		<circle cx="12" cy="8.2" r="1.4" fill="#060a13" stroke={rim} stroke-width="0.8" />
		<path d="M12 13.6 L12 16.2 M9.4 21.6 L12 16.2 L14.6 21.6" fill="none" stroke={rim} stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" />
		<rect x="10.2" y="16.2" width="3.6" height="2.6" rx="0.8" fill="var(--livery)" stroke={rim} stroke-width="0.8" />
	{:else if shipId === "helios"}
		<!-- Helios: twin-nacelle solar clipper -->
		<ellipse cx="6.6" cy="12" rx="2.7" ry="6.2" fill="var(--livery)" stroke={rim} stroke-width="1" />
		<ellipse cx="17.4" cy="12" rx="2.7" ry="6.2" fill="var(--livery)" stroke={rim} stroke-width="1" />
		<path d="M6.6 8.4 L17.4 8.4 M6.6 15.6 L17.4 15.6" stroke={rim} stroke-width="1" />
		<rect x="10.4" y="4.6" width="3.2" height="14.8" rx="1.6" fill="var(--livery)" stroke={rim} stroke-width="1" />
		<circle cx="12" cy="8.4" r="1.2" fill="#060a13" stroke={specular} stroke-width="0.8" />
	{:else}
		<!-- Aegis: armored hexagonal cruiser -->
		<path d="M12 1.6 L20.8 6.8 L20.8 17.2 L12 22.4 L3.2 17.2 L3.2 6.8 Z" fill="var(--livery)" stroke={rim} stroke-width="1" stroke-linejoin="round" />
		<path d="M12 5.4 L17.4 8.6 L17.4 15.4 L12 18.6 L6.6 15.4 L6.6 8.6 Z" fill="none" stroke={specular} stroke-width="0.9" stroke-linejoin="round" />
		<circle cx="12" cy="12" r="2" fill="#060a13" stroke={specular} stroke-width="0.9" />
	{/if}
</svg>