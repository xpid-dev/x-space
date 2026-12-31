<script lang="ts">
	import type { HullClass } from "$lib/engine/types";

	let {
		hull,
		class: className = "",
	}: {
		hull: HullClass;
		class?: string;
	} = $props();
</script>

<!-- Bespoke fleet silhouettes — stroke-consistent, livery-tinted via currentColor. -->
<svg
	viewBox="0 0 32 32"
	class={className}
	aria-hidden="true"
	fill="none"
	stroke="currentColor"
	stroke-width="1.7"
	stroke-linecap="round"
	stroke-linejoin="round"
>
	{#if hull === "vanguard"}
		<!-- Delta-wing interceptor -->
		<path d="M16 3 L27 27 L16 21 L5 27 Z" fill="currentColor" fill-opacity="0.16" />
		<path d="M16 3 L16 13.5" stroke-opacity="0.7" />
		<circle cx="12.4" cy="24.4" r="1.15" fill="currentColor" stroke="none" />
		<circle cx="19.6" cy="24.4" r="1.15" fill="currentColor" stroke="none" />
	{:else if hull === "cassini"}
		<!-- Dish-array deep-space probe -->
		<ellipse cx="16" cy="9.6" rx="6.9" ry="4.3" fill="currentColor" fill-opacity="0.14" />
		<path d="M9.1 9.6 A6.9 4.3 0 0 0 22.9 9.6" stroke-opacity="0.65" />
		<path d="M16 9.6 L16 4.6" />
		<circle cx="16" cy="3.9" r="1.2" fill="currentColor" stroke="none" />
		<path d="M16 13.9 L16 19" />
		<rect x="12.6" y="19" width="6.8" height="7.2" rx="1.3" fill="currentColor" fill-opacity="0.14" />
		<rect x="3.4" y="20.6" width="7" height="4.2" rx="0.9" />
		<rect x="21.6" y="20.6" width="7" height="4.2" rx="0.9" />
	{:else if hull === "helios"}
		<!-- Twin-nacelle solar clipper -->
		<rect x="13" y="5.5" width="6" height="21" rx="3" fill="currentColor" fill-opacity="0.16" />
		<rect x="5.4" y="9.5" width="5" height="15" rx="2.5" />
		<rect x="21.6" y="9.5" width="5" height="15" rx="2.5" />
		<path d="M10.4 12.5 L13 12.5 M19 12.5 L21.6 12.5 M10.4 19.5 L13 19.5 M19 19.5 L21.6 19.5" stroke-opacity="0.7" />
		<circle cx="7.9" cy="26.6" r="1.1" fill="currentColor" stroke="none" />
		<circle cx="24.1" cy="26.6" r="1.1" fill="currentColor" stroke="none" />
	{:else}
		<!-- Armored hexagonal cruiser (aegis) -->
		<path d="M16 3 L27 9.5 L27 22.5 L16 29 L5 22.5 L5 9.5 Z" fill="currentColor" fill-opacity="0.14" />
		<path d="M16 9.2 L21.8 12.6 L21.8 19.4 L16 22.8 L10.2 19.4 L10.2 12.6 Z" stroke-opacity="0.65" />
		<circle cx="16" cy="16" r="1.6" fill="currentColor" stroke="none" />
	{/if}
</svg>

<style>
	svg {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>