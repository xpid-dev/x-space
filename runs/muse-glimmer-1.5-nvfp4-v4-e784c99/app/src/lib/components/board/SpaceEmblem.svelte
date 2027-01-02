<script lang="ts">
	import type { Space } from "$lib/engine/types";

	let { space, size = 28 }: { space: Space; size?: number } = $props();
</script>

<svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
	{#if space.kind === "corner" && space.corner === "earth"}
		<circle cx="16" cy="16" r="9" />
		<path d="M8 12 C13 15, 19 15, 24 12 M8 20 C13 17, 19 17, 24 20" />
		<ellipse cx="16" cy="16" rx="13.5" ry="5" />
	{:else if space.kind === "corner" && space.corner === "black-hole"}
		<circle cx="16" cy="16" r="5" fill="currentColor" stroke="none" />
		<ellipse cx="16" cy="16" rx="13" ry="6" />
		<ellipse cx="16" cy="16" rx="9" ry="4" opacity="0.6" />
	{:else if space.kind === "corner"}
		<!-- Wormhole vortex: linked arcs -->
		<path d="M16 4 a12 12 0 1 1 -8.5 20" />
		<path d="M16 28 a12 12 0 1 0 8.5 -20" opacity="0.6" />
		<circle cx="16" cy="16" r="3" fill="currentColor" stroke="none" />
	{:else if space.kind === "galaxy"}
		<!-- Spiral galaxy -->
		<path d="M16 16 m-2 0 a2 2 0 1 0 4 0 a4.5 4.5 0 1 0 -9 0 a7 7 0 1 0 14 0" />
		<circle cx="16" cy="16" r="1.4" fill="currentColor" stroke="none" />
	{:else if space.kind === "card" && space.deck === "anomaly"}
		<!-- Flare prism -->
		<path d="M16 5 L26 25 L6 25 Z" />
		<path d="M16 5 L16 25 M10 16 L22 16" opacity="0.7" />
	{:else if space.kind === "card"}
		<!-- Signal dish -->
		<path d="M6 20 A12 12 0 0 1 26 20" />
		<path d="M16 20 L22 10 M16 20 L16 27 M16 27 L12 29 M16 27 L20 29" />
		<circle cx="16" cy="20" r="2" />
	{:else if space.name === "The Moon"}
		<path d="M21 6 A12 12 0 1 0 21 26 A9.5 9.5 0 0 1 21 6 Z" fill="currentColor" opacity="0.85" stroke="none" />
	{:else if space.name === "Saturn" || space.name === "Uranus" || space.name === "Neptune"}
		<circle cx="16" cy="16" r="8" />
		<ellipse cx="16" cy="16" rx="13" ry="4.5" transform="rotate(-18 16 16)" />
	{:else}
		<circle cx="16" cy="16" r="8.5" />
		<path d="M8.5 12.5 C12 10, 20 10, 23.5 12.5 M8.5 19.5 C12 22, 20 22, 23.5 19.5" opacity="0.6" />
	{/if}
</svg>
