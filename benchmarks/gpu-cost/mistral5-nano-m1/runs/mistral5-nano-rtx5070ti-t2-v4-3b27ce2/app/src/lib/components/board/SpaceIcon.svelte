<script lang="ts">
	import type { Space } from '$lib/engine/types';

	let { space }: { space: Space } = $props();
</script>

<svg class="space-icon" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
	{#if space.kind === 'corner' && space.corner === 'earth'}
		<circle cx="24" cy="24" r="10" fill="none" stroke="currentColor" stroke-width="2" />
		<path d="M8 24c5-8 27-8 32 0M8 24c5 8 27 8 32 0" fill="none" stroke="currentColor" stroke-width="1.5" />
		<path d="M24 5v5M24 38v5M5 24h5M38 24h5" stroke="currentColor" stroke-width="2" />
	{:else if space.kind === 'corner' && space.corner === 'wormhole'}
		<path d="M24 5c-9 0-16 8-16 18s7 18 16 18 16-8 16-18S33 5 24 5Z" fill="none" stroke="currentColor" stroke-width="2" />
		<path d="M24 11c-6 0-10 5-10 12s4 12 10 12 10-5 10-12-4-12-10-12Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="3 3" />
		<path d="m18 17 12 7-12 7Z" fill="currentColor" opacity=".8" />
	{:else if space.kind === 'corner'}
		<ellipse cx="24" cy="24" rx="20" ry="8" fill="none" stroke="currentColor" stroke-width="2" transform="rotate(-22 24 24)" />
		<circle cx="24" cy="24" r="8" fill="currentColor" opacity=".9" />
		<path d="M5 29c10 7 28 5 37-5" fill="none" stroke="currentColor" stroke-width="1.5" />
	{:else if space.kind === 'galaxy'}
		<path d="M24 24c-2-8 8-12 13-7s1 15-8 16-18-5-17-15 10-15 18-11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
		<path d="M24 24c2 8-8 12-13 7s-1-15 8-16 18 5 17 15-10 15-18 11" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" opacity=".65" />
		<circle cx="24" cy="24" r="3" fill="currentColor" />
	{:else if space.kind === 'card' && space.cardType === 'anomaly'}
		<path d="m24 5 15 27-15 11L9 32Z" fill="none" stroke="currentColor" stroke-width="2" />
		<path d="m24 12 8 17-8 7-8-7Z" fill="currentColor" opacity=".35" />
		<path d="M24 2v7M5 12l6 4M43 12l-6 4" stroke="currentColor" stroke-width="2" />
	{:else if space.kind === 'card'}
		<path d="M12 34a15 15 0 1 1 24 0" fill="none" stroke="currentColor" stroke-width="2" />
		<path d="M24 34V17M24 17l8-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
		<circle cx="24" cy="34" r="3" fill="currentColor" />
		<path d="M7 15h6M35 15h6M24 5v6" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
	{:else}
		<circle cx="24" cy="24" r="12" fill="none" stroke="currentColor" stroke-width="2" />
		<path d="M7 29c9-7 25-9 34-3" fill="none" stroke="currentColor" stroke-width="2" />
		<path d="M14 18c3-4 8-6 13-5" fill="none" stroke="currentColor" stroke-width="1.5" opacity=".7" />
		<circle cx="19" cy="27" r="2" fill="currentColor" opacity=".65" />
		<circle cx="29" cy="20" r="1.5" fill="currentColor" opacity=".65" />
	{/if}
</svg>

<style>
	.space-icon {
		display: block;
		width: 100%;
		height: 100%;
		overflow: visible;
	}
</style>
