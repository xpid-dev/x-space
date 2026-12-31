<script lang="ts">
	import type { Space } from '$lib/engine/types';

	let { space }: { space: Space } = $props();
</script>

<svg class="space-icon" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
	<g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
		{#if space.type === 'corner' && space.corner === 'earth'}
			<circle cx="16" cy="16" r="7" />
			<path d="M4 16h5M23 16h5M16 4v5M16 23v5M9 9l3 3M20 20l3 3M23 9l-3 3M12 20l-3 3" />
			<circle cx="16" cy="16" r="2" fill="currentColor" stroke="none" />
		{:else if space.type === 'corner' && space.corner === 'black-hole'}
			<ellipse cx="16" cy="16" rx="13" ry="5" transform="rotate(-25 16 16)" />
			<ellipse cx="16" cy="16" rx="8" ry="3" transform="rotate(-25 16 16)" />
			<circle cx="16" cy="16" r="3" fill="currentColor" stroke="none" />
		{:else if space.type === 'corner'}
			<circle cx="16" cy="16" r="5" />
			<path d="M3 16c5-9 21-9 26 0-5 9-21 9-26 0ZM8 7l16 18M24 7 8 25" />
		{:else if space.type === 'galaxy'}
			<path d="M16 16c-8-8-14 2-7 7 8 6 18-3 12-11C15 1 3 8 5 18" />
			<path d="M16 16c8 8 14-2 7-7-8-6-18 3-12 11C17 31 29 24 27 14" opacity=".55" />
			<circle cx="16" cy="16" r="2" fill="currentColor" stroke="none" />
		{:else if space.type === 'card' && space.deck === 'subspace'}
			<path d="M5 24h22M8 24V13l8-7 8 7v11M12 24v-7h8v7M16 6V3M11 4l2 3M21 4l-2 3" />
			<path d="M3 16h4M25 16h4" />
		{:else if space.type === 'card'}
			<path d="m16 3 4 9 9 4-9 4-4 9-4-9-9-4 9-4Z" />
			<path d="m16 10 2 4 4 2-4 2-2 4-2-4-4-2 4-2Z" fill="currentColor" stroke="none" />
		{:else}
			<circle cx="16" cy="16" r="7" />
			{#if space.index % 3 === 0}
				<ellipse cx="16" cy="16" rx="14" ry="4" transform="rotate(-20 16 16)" />
			{:else if space.index % 3 === 1}
				<path d="M11 12c2-2 5-2 7 0M18 20c2-1 4-1 5 1M10 19c1 1 2 2 4 2" />
			{:else}
				<path d="M16 9v14M9 16h14M11 11l10 10M21 11 11 21" opacity=".65" />
			{/if}
		{/if}
	</g>
</svg>

<style>
	.space-icon {
		display: block;
		width: 1.65rem;
		height: 1.65rem;
		flex: 0 0 auto;
	}
</style>
