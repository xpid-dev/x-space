<script lang="ts">
	import type { Space } from "$lib/engine/types.js";

	interface Props {
		space: Space;
	}
	let { space }: Props = $props();
</script>

<svg class="emblem" viewBox="0 0 32 32" aria-hidden="true">
	{#if space.kind === "corner" && space.corner === "earth"}
		<circle cx="16" cy="16" r="10" fill="none" stroke="currentColor" stroke-width="2" />
		<ellipse cx="16" cy="16" rx="14" ry="4.5" fill="none" stroke="currentColor" stroke-width="1.4" transform="rotate(-18 16 16)" />
		<circle cx="16" cy="16" r="5" fill="currentColor" />
	{:else if space.kind === "corner" && space.corner === "black-hole"}
		<circle cx="16" cy="16" r="5" fill="currentColor" />
		<ellipse cx="16" cy="16" rx="13" ry="4" fill="none" stroke="currentColor" stroke-width="2" transform="rotate(-24 16 16)" />
		<ellipse cx="16" cy="16" rx="9" ry="2.6" fill="none" stroke="currentColor" stroke-width="1.2" transform="rotate(14 16 16)" />
	{:else if space.kind === "corner"}
		<circle cx="16" cy="16" r="4" fill="currentColor" />
		<path d="M16 3 A13 13 0 0 1 29 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />
		<path d="M16 29 A13 13 0 0 1 3 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />
	{:else if space.kind === "galaxy"}
		<path d="M16 4 C24 10 26 22 16 28 C6 22 8 10 16 4 Z" fill="none" stroke="currentColor" stroke-width="2" />
		<circle cx="16" cy="16" r="3" fill="currentColor" />
		<path d="M9 11 C13 13 19 13 23 11 M9 21 C13 19 19 19 23 21" stroke="currentColor" stroke-width="1.2" fill="none" />
	{:else if space.kind === "anomaly"}
		<polygon points="16,4 26,24 6,24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" />
		<path d="M16 12 L16 19 M16 22.5 L16 23" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
	{:else if space.kind === "subspace"}
		<path d="M16 6 L20 16 L16 26 L12 16 Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" />
		<circle cx="16" cy="16" r="2.4" fill="currentColor" />
	{:else if space.name === "The Moon"}
		<path d="M22 5 A11 11 0 1 0 22 27 A9 9 0 1 1 22 5 Z" fill="currentColor" />
		<circle cx="13" cy="14" r="1.6" fill="#060a13" opacity="0.5" />
		<circle cx="16" cy="20" r="1.2" fill="#060a13" opacity="0.5" />
	{:else if space.name === "Saturn"}
		<circle cx="16" cy="16" r="6" fill="currentColor" />
		<ellipse cx="16" cy="16" rx="13" ry="3.6" fill="none" stroke="currentColor" stroke-width="1.6" />
	{:else}
		<circle cx="16" cy="16" r="9" fill="none" stroke="currentColor" stroke-width="2" />
		<circle cx="13" cy="13" r="1.5" fill="currentColor" />
		<circle cx="19" cy="19" r="1.2" fill="currentColor" />
	{/if}
</svg>

<style>
	.emblem {
		width: 100%;
		height: 100%;
	}
</style>
