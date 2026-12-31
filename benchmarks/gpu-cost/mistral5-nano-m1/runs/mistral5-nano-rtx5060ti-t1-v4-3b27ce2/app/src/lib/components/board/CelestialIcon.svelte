<script lang="ts">
	import type { Space } from '$lib/engine/types';

	let { space, class: className = '' }: { space: Space; class?: string } = $props();
</script>

<svg class={className} viewBox="0 0 48 48" fill="none" aria-hidden="true">
	{#if space.kind === 'corner' && space.corner === 'earth'}
		<circle cx="24" cy="24" r="10" stroke="currentColor" stroke-width="2" />
		<path d="M8 29c8-8 24-8 32 0M12 15c7 5 17 5 24 0" stroke="currentColor" stroke-width="1.5" />
		<path d="M24 5v5M24 38v5M5 24h5M38 24h5" stroke="currentColor" stroke-width="2" />
	{:else if space.kind === 'corner' && space.corner === 'black-hole'}
		<ellipse cx="24" cy="24" rx="19" ry="7" transform="rotate(-18 24 24)" stroke="currentColor" stroke-width="2" />
		<ellipse cx="24" cy="24" rx="12" ry="4" transform="rotate(-18 24 24)" stroke="currentColor" stroke-width="1.5" />
		<circle cx="24" cy="24" r="5" fill="currentColor" />
		<path d="M7 16l5 3M36 34l5 3" stroke="currentColor" stroke-width="2" />
	{:else if space.kind === 'corner'}
		<path d="M24 5c10 0 18 8 18 19S34 43 24 43 6 35 6 24 14 5 24 5Z" stroke="currentColor" stroke-width="1.5" />
		<path d="M24 11c7 0 12 6 12 13S31 37 24 37 12 31 12 24s5-13 12-13Z" stroke="currentColor" stroke-width="2" />
		<path d="M5 24h10M33 24h10M24 3v8M24 37v8" stroke="currentColor" stroke-width="2" />
	{:else if space.kind === 'galaxy'}
		<path d="M24 24c-2-8 8-12 14-7 7 6 2 18-8 20-13 3-23-8-19-19C15 7 33 4 41 15" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
		<path d="M24 24c5 1 7 7 3 11-5 5-14 1-14-6 0-9 12-14 20-8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
		<circle cx="24" cy="24" r="3" fill="currentColor" />
	{:else if space.kind === 'card' && space.deck === 'anomaly'}
		<path d="M24 4l5 14 14 6-14 5-5 15-5-15-14-5 14-6 5-14Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round" />
		<path d="M24 13v21M14 24h20" stroke="currentColor" stroke-width="1.5" />
	{:else if space.kind === 'card'}
		<path d="M10 34h28M14 34V19a10 10 0 0 1 20 0v15M24 9v25M17 14l7 5 7-5" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
		<path d="M7 39h34" stroke="currentColor" stroke-width="2" />
	{:else if space.index === 15 || space.index === 16}
		<circle cx="24" cy="24" r="10" stroke="currentColor" stroke-width="2" />
		<ellipse cx="24" cy="24" rx="21" ry="6" transform="rotate(-18 24 24)" stroke="currentColor" stroke-width="2" />
		<path d="M17 20h14M15 25h18" stroke="currentColor" stroke-width="1" opacity=".65" />
	{:else if space.index === 27}
		<path d="M34 7a18 18 0 1 0 7 27A15 15 0 0 1 34 7Z" stroke="currentColor" stroke-width="2" />
		<circle cx="18" cy="19" r="3" stroke="currentColor" stroke-width="1.5" />
		<circle cx="15" cy="30" r="2" fill="currentColor" />
	{:else if space.index === 26}
		<circle cx="24" cy="24" r="15" stroke="currentColor" stroke-width="2" />
		<circle cx="24" cy="24" r="8" stroke="currentColor" stroke-width="1.5" stroke-dasharray="3 3" />
		<path d="M24 3v8M24 37v8M3 24h8M37 24h8" stroke="currentColor" stroke-width="2" />
	{:else if space.index === 12 || space.index === 13}
		<circle cx="24" cy="24" r="14" stroke="currentColor" stroke-width="2" />
		<path d="M12 18h24M10 24h28M13 30h22M18 12c-4 8-4 16 0 24M30 12c4 8 4 16 0 24" stroke="currentColor" stroke-width="1.5" />
	{:else if space.index === 19 || space.index === 20}
		<circle cx="24" cy="24" r="13" stroke="currentColor" stroke-width="2" />
		<ellipse cx="24" cy="24" rx="20" ry="5" transform="rotate(18 24 24)" stroke="currentColor" stroke-width="1.5" />
		<path d="M17 15l5 8-3 10M30 13l-4 9 5 12" stroke="currentColor" stroke-width="1.5" />
	{:else if space.index === 1 || space.index === 2 || space.index === 5 || space.index === 6 || space.index === 8 || space.index === 9 || space.index === 22 || space.index === 23}
		<circle cx="24" cy="24" r="13" stroke="currentColor" stroke-width="2" />
		<circle cx="19" cy="19" r="3" stroke="currentColor" stroke-width="1.5" />
		<circle cx="30" cy="27" r="4" stroke="currentColor" stroke-width="1.5" />
		<path d="M12 31l5-3M29 13l4 3" stroke="currentColor" stroke-width="1.5" />
	{:else}
		<circle cx="24" cy="24" r="13" stroke="currentColor" stroke-width="2" />
		<path d="M24 11v26M11 24h26" stroke="currentColor" stroke-width="1.5" opacity=".65" />
	{/if}
</svg>

<style>
	svg {
		display: block;
		width: 100%;
		height: 100%;
		overflow: visible;
	}
</style>
