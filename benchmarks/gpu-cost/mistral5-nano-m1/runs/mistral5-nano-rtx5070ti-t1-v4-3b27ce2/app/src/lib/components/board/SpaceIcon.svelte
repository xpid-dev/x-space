<script lang="ts">
	import type { Space } from '$lib/engine/types';

	let { space, class: className = '' }: { space: Space; class?: string } = $props();
</script>

<svg class={className} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
	{#if space.kind === 'corner'}
		{#if space.corner === 'earth'}
			<circle cx="24" cy="24" r="10" fill="none" stroke="currentColor" stroke-width="2" />
			<ellipse cx="24" cy="24" rx="20" ry="7" fill="none" stroke="currentColor" stroke-width="1.5" transform="rotate(-24 24 24)" />
			<path d="M14 20c5-5 14-6 21-1M17 31c7 3 14 2 19-2" fill="none" stroke="currentColor" stroke-width="1.5" />
		{:else if space.corner === 'black-hole'}
			<circle cx="24" cy="24" r="7" fill="currentColor" opacity=".9" />
			<ellipse cx="24" cy="24" rx="21" ry="8" fill="none" stroke="currentColor" stroke-width="2" transform="rotate(-18 24 24)" />
			<path d="M5 29c10 7 27 7 38-2" fill="none" stroke="currentColor" stroke-width="1.5" />
		{:else}
			<ellipse cx="18" cy="24" rx="12" ry="17" fill="none" stroke="currentColor" stroke-width="2" transform="rotate(28 18 24)" />
			<ellipse cx="30" cy="24" rx="12" ry="17" fill="none" stroke="currentColor" stroke-width="2" transform="rotate(-28 30 24)" />
			<circle cx="24" cy="24" r="3" fill="currentColor" />
		{/if}
	{:else if space.kind === 'galaxy'}
		<path d="M24 5c8 0 15 7 15 15 0 12-13 21-24 18C5 36 3 22 10 14c6-7 17-8 23-2 5 5 3 13-3 16-5 2-11-1-11-6 0-4 4-7 8-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
		<circle cx="24" cy="24" r="3" fill="currentColor" />
	{:else if space.kind === 'card'}
		{#if space.deck === 'anomaly'}
			<path d="M24 4 42 36H6Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" />
			<path d="m24 12 8 17H16Z" fill="currentColor" opacity=".35" />
			<path d="M24 4v32M6 36l18-12 18 12" fill="none" stroke="currentColor" stroke-width="1.5" />
		{:else}
			<path d="M10 34h28M14 34V20a10 10 0 0 1 20 0v14M24 10v8M17 14l4 5M31 14l-4 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
			<circle cx="24" cy="20" r="3" fill="currentColor" />
			<path d="M7 25c-3 5-3 9 0 13M41 25c3 5 3 9 0 13" fill="none" stroke="currentColor" stroke-width="1.5" />
		{/if}
	{:else}
		<circle cx="24" cy="24" r="12" fill="none" stroke="currentColor" stroke-width="2" />
		<path d="M15 18c5-4 13-4 18 0M14 29c7 4 14 3 20-1" fill="none" stroke="currentColor" stroke-width="1.5" />
		<circle cx="19" cy="22" r="2" fill="currentColor" opacity=".65" />
		<circle cx="29" cy="28" r="1.5" fill="currentColor" opacity=".65" />
		{#if space.sector === 'ringed-sector' || space.sector === 'home-orbit' || space.sector === 'jovian-system'}
			<ellipse cx="24" cy="24" rx="22" ry="6" fill="none" stroke="currentColor" stroke-width="1.5" transform="rotate(-18 24 24)" />
		{/if}
		{#if space.sector === 'inner-rock' || space.sector === 'asteroid-belt'}
			<path d="m7 12 3 3m28 20 3 3M38 8l2 4" stroke="currentColor" stroke-width="1.5" />
		{/if}
	{/if}
</svg>
