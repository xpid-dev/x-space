<script lang="ts">
	import type { Space } from "$lib/engine/types";

	let { space }: { space: Space } = $props();

	function stroke(): string {
		switch (space.kind) {
			case "property":
				return "#e9eefb";
			case "galaxy":
				return "#58b8ff";
			case "card":
				return space.deck === "anomaly" ? "#ff7a59" : "#4be1ff";
			case "corner":
				return space.corner === "black-hole" ? "#ff5c77" : space.corner === "earth" ? "#4fe3a5" : "#8f7bff";
		}
	}
</script>

<svg class="emblem" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke={stroke()} stroke-width="1.6" stroke-linecap="round">
	{#if space.kind === "corner" && space.corner === "earth"}
		<circle cx="12" cy="12" r="5.5" />
		<circle cx="12" cy="12" r="9.5" stroke-dasharray="3 3" />
		<circle cx="12" cy="12" r="1.6" fill={stroke()} stroke="none" />
	{:else if space.kind === "corner" && space.corner === "black-hole"}
		<circle cx="12" cy="12" r="3.2" fill={stroke()} stroke="none" />
		<ellipse cx="12" cy="12" rx="9.5" ry="4" transform="rotate(-18 12 12)" />
		<ellipse cx="12" cy="12" rx="6.5" ry="2.6" transform="rotate(-18 12 12)" opacity="0.6" />
	{:else if space.kind === "corner"}
		<!-- Linked twin vortex -->
		<circle cx="9" cy="12" r="5" />
		<circle cx="15" cy="12" r="5" />
		<path d="M9 12 A5 5 0 0 1 14 7 M15 12 A5 5 0 0 1 10 17" opacity="0.7" />
	{:else if space.kind === "galaxy"}
		<!-- Spiral gate -->
		<path d="M12 12 m0 -8.5 a8.5 8.5 0 1 1 -8.5 8.5 a6 6 0 1 0 6 -6 a3.4 3.4 0 1 1 -3.4 3.4" />
		<circle cx="12" cy="12" r="1.2" fill={stroke()} stroke="none" />
	{:else if space.kind === "card"}
		{#if space.deck === "anomaly"}
			<!-- Flare prism -->
			<path d="M12 3 L20 19 L4 19 Z" />
			<path d="M12 3 L12 19 M8 13 L16 13" opacity="0.7" />
			<path d="M12 3 L9 1 M12 3 L15 1" opacity="0.7" />
		{:else}
			<!-- Signal dish -->
			<path d="M4 15 A9 9 0 0 1 20 15 L17 15 A6 6 0 0 0 7 15 Z" />
			<path d="M12 15 L12 19 M8 21 L16 21" />
			<path d="M12 15 L19 7" opacity="0.7" />
		{/if}
	{:else if space.name === "The Moon"}
		<!-- Cratered crescent -->
		<path d="M18 15 A8 8 0 1 1 9 6 A6.5 6.5 0 0 0 18 15 Z" />
		<circle cx="9" cy="14" r="1.1" fill={stroke()} stroke="none" opacity="0.7" />
	{:else if space.name === "Saturn"}
		<!-- Ringed orb -->
		<circle cx="12" cy="12" r="5.5" />
		<ellipse cx="12" cy="12" rx="10" ry="3.4" transform="rotate(-18 12 12)" />
	{:else}
		<!-- Ringed orb, generic planet -->
		<circle cx="12" cy="12" r="6" />
		<circle cx="9.5" cy="10" r="1.3" fill={stroke()} stroke="none" opacity="0.65" />
		<path d="M6.5 16.5 A6 6 0 0 0 17.5 16.5" opacity="0.5" />
	{/if}
</svg>

<style>
	.emblem {
		width: 100%;
		height: 100%;
		display: block;
	}
</style>
