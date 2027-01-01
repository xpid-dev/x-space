<script lang="ts">
	import type { Space } from '$lib/engine/types';

	let { space }: { space: Space } = $props();

	const iconKey = $derived(
		space.kind === 'corner'
			? space.corner
			: space.kind === 'card'
				? space.deck
				: space.kind === 'galaxy'
					? 'galaxy'
					: space.name === 'The Moon'
						? 'moon'
						: space.name === 'Saturn'
							? 'saturn'
							: 'planet',
	);
	const color = $derived(space.color);
</script>

<svg
	class="h-full w-full"
	viewBox="0 0 32 32"
	fill="none"
	aria-hidden="true"
	style="color: {color}"
>
	{#if iconKey === 'earth'}
		<circle cx="16" cy="16" r="7" stroke="currentColor" stroke-width="2" />
		<ellipse cx="16" cy="16" rx="13" ry="4.5" stroke="currentColor" stroke-width="1.4" transform="rotate(-18 16 16)" />
		<path d="M11 13 Q16 10.5 21 13" stroke="currentColor" stroke-width="1.4" />
	{:else if iconKey === 'wormhole-alpha' || iconKey === 'wormhole-beta'}
		<ellipse cx="16" cy="16" rx="11" ry="6.5" stroke="currentColor" stroke-width="2" transform="rotate(-24 16 16)" />
		<ellipse cx="16" cy="16" rx="6" ry="3.4" stroke="currentColor" stroke-width="1.4" transform="rotate(-24 16 16)" />
		<circle cx="16" cy="16" r="1.8" fill="currentColor" />
	{:else if iconKey === 'black-hole'}
		<circle cx="16" cy="16" r="5" fill="currentColor" opacity="0.9" />
		<ellipse cx="16" cy="16" rx="13" ry="4" stroke="#ffb84d" stroke-width="2" transform="rotate(-14 16 16)" />
	{:else if iconKey === 'galaxy'}
		<path d="M16 16 m-2 0 a2 2 0 1 1 4 0 a6 6 0 1 1 -12 0 a10 10 0 1 1 20 0" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
		<circle cx="16" cy="16" r="1.6" fill="currentColor" />
	{:else if iconKey === 'cosmic-anomaly'}
		<path d="M16 4 L18.5 12 L27 13 L20.5 18 L22.5 26 L16 21.5 L9.5 26 L11.5 18 L5 13 L13.5 12 Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" />
		<circle cx="16" cy="15" r="2.4" fill="currentColor" />
	{:else if iconKey === 'subspace'}
		<path d="M9 21 L16 9 L23 21 Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" />
		<path d="M13 21 L16 15 L19 21" stroke="currentColor" stroke-width="1.4" />
		<path d="M6 25 H26" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
	{:else if iconKey === 'moon'}
		<path d="M21 5 A11 11 0 1 0 27 20 A9 9 0 0 1 21 5 Z" fill="currentColor" />
	{:else if iconKey === 'saturn'}
		<circle cx="16" cy="16" r="6.5" stroke="currentColor" stroke-width="2" />
		<ellipse cx="16" cy="16" rx="13" ry="4" stroke="currentColor" stroke-width="1.4" />
	{:else}
		<circle cx="16" cy="16" r="8.5" stroke="currentColor" stroke-width="2" />
		<path d="M8.5 13.5 Q16 10 23.5 13.5" stroke="currentColor" stroke-width="1.3" />
		<circle cx="13" cy="19" r="1.4" fill="currentColor" />
	{/if}
</svg>
