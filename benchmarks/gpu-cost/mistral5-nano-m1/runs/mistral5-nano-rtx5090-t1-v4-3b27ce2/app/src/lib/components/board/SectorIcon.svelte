<script lang="ts">
	import type { Space } from "$lib/engine/types";

	let { space }: { space: Space } = $props();
</script>

<svg class="sector-icon" viewBox="0 0 32 32" aria-hidden="true">
	{#if space.kind === "corner" && space.corner === "earth"}
		<circle cx="16" cy="16" r="7" fill="none" stroke="currentColor" stroke-width="2" />
		<ellipse cx="16" cy="16" rx="14" ry="5" fill="none" stroke="currentColor" stroke-width="1.5" transform="rotate(-25 16 16)" />
		<path d="M16 3v5m0 16v5M3 16h5m16 0h5" stroke="currentColor" stroke-width="1.5" />
	{:else if space.kind === "corner" && (space.corner === "wormhole-alpha" || space.corner === "wormhole-beta")}
		<ellipse cx="16" cy="16" rx="12" ry="6" fill="none" stroke="currentColor" stroke-width="2" transform="rotate(35 16 16)" />
		<ellipse cx="16" cy="16" rx="7" ry="12" fill="none" stroke="currentColor" stroke-width="1.5" transform="rotate(-35 16 16)" />
		<circle cx="16" cy="16" r="3" fill="currentColor" />
	{:else if space.kind === "corner" && space.corner === "black-hole"}
		<circle cx="16" cy="16" r="5" fill="currentColor" />
		<ellipse cx="16" cy="16" rx="14" ry="5" fill="none" stroke="currentColor" stroke-width="2" transform="rotate(-20 16 16)" />
		<path d="M4 9c8 2 15 8 23 15M28 7C20 10 12 17 5 25" fill="none" stroke="currentColor" stroke-width="1.2" />
	{:else if space.kind === "galaxy"}
		<path d="M16 16c-1-5 5-7 8-3s0 10-6 10-12-5-10-12 10-10 16-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
		<circle cx="16" cy="16" r="2" fill="currentColor" />
	{:else if space.kind === "card" && space.deck === "anomaly"}
		<path d="m16 3 4 9 9-4-5 9 5 9-9-4-4 7-4-7-9 4 5-9-5-9 9 4Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" />
		<circle cx="16" cy="16" r="3" fill="currentColor" />
	{:else if space.kind === "card"}
		<path d="M7 22a10 10 0 0 1 18 0M16 22V9m-5 0h10M16 9l6-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
		<path d="M5 25h22" stroke="currentColor" stroke-width="1.5" />
	{:else if space.name === "Saturn" || space.name === "The Moon" || space.name === "Jupiter"}
		<circle cx="16" cy="16" r="7" fill="none" stroke="currentColor" stroke-width="2" />
		<ellipse cx="16" cy="16" rx="14" ry="4" fill="none" stroke="currentColor" stroke-width="1.5" transform="rotate(-20 16 16)" />
		<path d="M12 12c3 2 6 2 9 0M11 18c4 2 7 2 11 0" fill="none" stroke="currentColor" stroke-width="1" />
	{:else}
		<circle cx="16" cy="16" r="8" fill="none" stroke="currentColor" stroke-width="2" />
		<path d="M16 5v4m0 14v4M5 16h4m14 0h4" stroke="currentColor" stroke-width="1.5" />
		<circle cx="13" cy="13" r="2" fill="currentColor" opacity=".65" />
	{/if}
</svg>

<style>
	.sector-icon {
		width: 25px;
		height: 25px;
		color: var(--sector-color);
		flex: 0 0 auto;
	}
</style>
