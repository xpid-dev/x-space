<script lang="ts">
	import type { BoardSpace } from '$lib/engine/types';

	let { space }: { space: BoardSpace } = $props();
</script>

<svg class="space-icon" viewBox="0 0 32 32" aria-hidden="true">
	{#if space.kind === 'corner' && space.corner === 'earth'}
		<circle cx="16" cy="16" r="7" />
		<ellipse cx="16" cy="16" rx="14" ry="5" transform="rotate(-25 16 16)" />
		<path d="M16 3v3M16 26v3M3 16h3M26 16h3" />
	{:else if space.kind === 'corner' && space.group === 'wormhole'}
		<path d="M25 7c-8-7-20 1-17 10 3 8 15 8 17 1 2-6-7-10-12-5-4 4 0 9 5 8" />
		<circle cx="16" cy="16" r="3" />
	{:else if space.kind === 'corner' && space.group === 'black-hole'}
		<ellipse cx="16" cy="17" rx="14" ry="5" transform="rotate(-18 16 17)" />
		<circle cx="16" cy="16" r="6" class="icon-fill" />
		<path d="M4 11c5-5 18-5 24 1M5 25c7 4 17 3 22-2" />
	{:else if space.kind === 'galaxy'}
		<path d="M27 5C13 1 3 12 8 22c4 8 17 7 18-1 1-6-8-9-12-4-3 4 1 8 5 6" />
		<circle cx="16" cy="16" r="2" class="icon-fill" />
	{:else if space.kind === 'card' && space.deck === 'anomaly'}
		<path d="m16 2 4 9 9-3-6 8 6 7-9-2-4 9-4-9-9 2 6-7-6-8 9 3Z" />
		<circle cx="16" cy="16" r="3" class="icon-fill" />
	{:else if space.kind === 'card'}
		<path d="M5 23h22M8 23V12l8-7 8 7v11M12 23v-7h8v7" />
		<path d="M11 8c-3 2-4 5-4 8M21 8c3 2 4 5 4 8M16 2v3" />
	{:else if space.group === 'inner-rock'}
		<circle cx="16" cy="16" r="10" />
		<circle cx="12" cy="13" r="2" /><circle cx="20" cy="19" r="3" /><circle cx="20" cy="10" r="1.5" />
	{:else if space.group === 'red-frontier'}
		<circle cx="16" cy="16" r="10" />
		<path d="m9 12 5-3 4 2 5-1M8 20l6 2 4-2 6 1" />
	{:else if space.group === 'asteroid-belt'}
		<path d="m5 20 4-9 7-4 7 5-2 10-9 4Z" />
		<path d="m9 11 5 5 9-4M14 16l-1 9" />
	{:else if space.group === 'jovian-system'}
		<circle cx="16" cy="16" r="11" />
		<path d="M6 12h20M5 17h22M7 22h18" />
		<ellipse cx="16" cy="16" rx="15" ry="4" transform="rotate(-15 16 16)" />
	{:else if space.group === 'ringed-sector'}
		<circle cx="16" cy="16" r="8" />
		<ellipse cx="16" cy="16" rx="15" ry="5" transform="rotate(-20 16 16)" />
	{:else if space.group === 'ice-giants'}
		<circle cx="16" cy="16" r="10" />
		<path d="M8 10c5 3 11 3 16 0M7 20c6-3 12-3 18 0" />
	{:else if space.group === 'kuiper-edge'}
		<circle cx="11" cy="12" r="5" /><circle cx="22" cy="20" r="7" />
		<path d="M4 25 27 6" />
	{:else}
		<circle cx="16" cy="16" r="9" />
		<circle cx="13" cy="13" r="2" /><circle cx="20" cy="19" r="3" />
		<path d="M3 16c4-8 22-8 26 0M3 16c4 8 22 8 26 0" />
	{/if}
</svg>

<style>
	.space-icon { display: block; width: 100%; height: 100%; overflow: visible; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
	.icon-fill { fill: currentColor; stroke: none; }
</style>
