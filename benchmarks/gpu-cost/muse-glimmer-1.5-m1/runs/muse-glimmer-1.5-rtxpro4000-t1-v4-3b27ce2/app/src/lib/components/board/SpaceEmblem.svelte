<script lang="ts">
	import type { Space } from '$lib/engine/types';

	let { space }: { space: Space } = $props();
</script>

<svg viewBox="0 0 24 24" class="emblem" aria-hidden="true">
	{#if space.kind === 'corner' && space.corner === 'earth'}
		<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.6" />
		<path d="M4 12 H20 M12 4 C9 8 9 16 12 20 M12 4 C15 8 15 16 12 20" stroke="currentColor" fill="none" stroke-width="1.2" />
	{:else if space.kind === 'corner' && space.corner === 'black-hole'}
		<circle cx="12" cy="12" r="3.4" fill="currentColor" />
		<ellipse cx="12" cy="12" rx="9" ry="3.4" fill="none" stroke="currentColor" stroke-width="1.5" transform="rotate(-18 12 12)" />
	{:else if space.kind === 'corner'}
		<circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.6" />
		<path d="M12 2 A10 10 0 0 1 22 12 M12 22 A10 10 0 0 1 2 12" stroke="currentColor" fill="none" stroke-width="1.5" stroke-dasharray="3 2" />
		<circle cx="12" cy="12" r="6.4" fill="none" stroke="currentColor" stroke-width="1" opacity="0.6" />
	{:else if space.kind === 'galaxy'}
		<path d="M12 3 A9 9 0 1 0 12 21 A9 9 0 0 0 12 3 M12 7 A5 5 0 1 0 12 17 A5 5 0 0 0 12 7" fill="none" stroke="currentColor" stroke-width="1.5" />
		<circle cx="12" cy="12" r="1.8" fill="currentColor" />
	{:else if space.kind === 'card' && space.deck === 'anomaly'}
		<path d="M12 3 L20 19 L4 19 Z" fill="none" stroke="currentColor" stroke-width="1.6" />
		<path d="M12 8 L12 13 M12 16.4 L12 16.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
	{:else if space.kind === 'card'}
		<path d="M4 5 H14 L20 11 V19 H4 Z" fill="none" stroke="currentColor" stroke-width="1.6" />
		<path d="M7 10 H15 M7 14 H12" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
	{:else}
		<circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="1.6" />
		{#if space.name === 'The Moon' || space.name === 'Europa' || space.name === 'Titan' || space.name === 'Enceladus'}
			<circle cx="9.5" cy="10" r="1.2" fill="currentColor" />
			<circle cx="14" cy="14" r="1.5" fill="currentColor" />
			<circle cx="13" cy="9" r="0.9" fill="currentColor" />
		{:else if space.name === 'Saturn'}
			<ellipse cx="12" cy="12" rx="10" ry="3" fill="none" stroke="currentColor" stroke-width="1.3" transform="rotate(-18 12 12)" />
		{:else}
			<path d="M12 5 V19 M5 12 H19" stroke="currentColor" stroke-width="1.1" opacity="0.7" />
		{/if}
	{/if}
</svg>

<style>
	.emblem { width: 1.15rem; height: 1.15rem; flex: none; }
</style>
