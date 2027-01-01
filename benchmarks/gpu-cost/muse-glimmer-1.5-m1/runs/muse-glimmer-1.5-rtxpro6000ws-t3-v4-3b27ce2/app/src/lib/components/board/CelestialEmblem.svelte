<script lang="ts">
	import type { Space } from '$lib/engine/types';

	let { space }: { space: Space } = $props();
</script>

<svg viewBox="0 0 32 32" aria-hidden="true" class="emblem">
	{#if space.kind === 'corner'}
		{#if space.corner === 'earth'}
			<circle cx="16" cy="16" r="7" fill="currentColor" />
			<ellipse cx="16" cy="16" rx="13" ry="4.5" fill="none" stroke="currentColor" stroke-width="1.6" />
		{:else if space.corner === 'black-hole'}
			<circle cx="16" cy="16" r="6" fill="#060a13" stroke="currentColor" stroke-width="2" />
			<ellipse cx="16" cy="16" rx="13" ry="4" fill="none" stroke="currentColor" stroke-width="1.6" transform="rotate(-18 16 16)" />
		{:else}
			<path d="M16 4 A12 12 0 0 1 28 16" fill="none" stroke="currentColor" stroke-width="2.2" />
			<path d="M28 16 A12 12 0 0 1 16 28" fill="none" stroke="currentColor" stroke-width="2.2" opacity="0.6" />
			<circle cx="16" cy="16" r="4" fill="currentColor" />
		{/if}
	{:else if space.kind === 'galaxy'}
		<path d="M16 3 C22 10 22 22 16 29 C10 22 10 10 16 3 Z" fill="none" stroke="currentColor" stroke-width="2" />
		<path d="M16 3 C19 11 19 21 16 29 M16 3 C13 11 13 21 16 29" fill="none" stroke="currentColor" stroke-width="1.1" opacity="0.7" />
	{:else if space.kind === 'anomaly'}
		<path d="M16 3 L28 26 L4 26 Z" fill="none" stroke="currentColor" stroke-width="2" />
		<path d="M16 13 L16 21 M12 18 L20 18" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
	{:else if space.kind === 'subspace'}
		<path d="M6 20 Q16 8 26 20" fill="none" stroke="currentColor" stroke-width="2" />
		<path d="M10 24 Q16 16 22 24" fill="none" stroke="currentColor" stroke-width="2" opacity="0.7" />
		<circle cx="16" cy="27" r="2.4" fill="currentColor" />
	{:else if space.name === 'The Moon'}
		<path d="M21 5 A11 11 0 1 0 21 27 A9 9 0 1 1 21 5 Z" fill="currentColor" />
	{:else if space.name === 'Saturn'}
		<circle cx="16" cy="16" r="6" fill="currentColor" />
		<ellipse cx="16" cy="16" rx="13" ry="4" fill="none" stroke="currentColor" stroke-width="1.8" />
	{:else}
		<circle cx="16" cy="16" r="8" fill="currentColor" />
		<circle cx="13" cy="13" r="2" fill="#060a13" opacity="0.45" />
		<circle cx="19" cy="19" r="1.4" fill="#060a13" opacity="0.35" />
	{/if}
</svg>

<style>
	.emblem {
		width: 100%;
		height: 100%;
	}
</style>
