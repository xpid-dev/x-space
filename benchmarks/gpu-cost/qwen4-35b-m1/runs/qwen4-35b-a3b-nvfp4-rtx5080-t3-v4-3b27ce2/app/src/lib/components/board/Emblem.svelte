<script lang="ts">
	import type { Space } from '../../engine/types';

	let { space }: { space: Space } = $props();

	/** Crescent-moon variant for The Moon (27); ringed variant for Saturn (15). */
	const variant = $derived(
		space.kind === 'property' && space.index === 27
			? 'crescent'
			: space.kind === 'property' && space.index === 15
				? 'ringed'
				: 'standard',
	);
</script>

<svg
	viewBox="0 0 32 32"
	fill="none"
	stroke="currentColor"
	stroke-width="1.6"
	stroke-linecap="round"
	stroke-linejoin="round"
	class="emblem-svg"
	aria-hidden="true"
>
	{#if space.kind === 'earth'}
		<circle cx="16" cy="16" r="7.5" />
		<path d="M9.5 13.5c2 1.6 4 1.2 5.5 2.6s.4 3.4 2 4.6" opacity="0.75" />
		<ellipse cx="16" cy="16" rx="13" ry="4.6" transform="rotate(-18 16 16)" opacity="0.85" />
	{:else if space.kind === 'wormhole'}
		<path d="M16 4a12 12 0 0 1 12 12" />
		<path d="M16 9a7 7 0 0 1 7 7" />
		<path d="M16 28A12 12 0 0 1 4 16" />
		<path d="M16 23a7 7 0 0 1-7-7" />
		<circle cx="16" cy="16" r="2.2" fill="currentColor" stroke="none" />
	{:else if space.kind === 'blackhole'}
		<circle cx="16" cy="16" r="4.4" fill="currentColor" stroke="none" />
		<ellipse cx="16" cy="16" rx="12.5" ry="5.4" transform="rotate(-14 16 16)" />
		<ellipse cx="16" cy="16" rx="8.6" ry="3.4" transform="rotate(-14 16 16)" opacity="0.6" />
	{:else if space.kind === 'galaxy'}
		<circle cx="16" cy="16" r="2" fill="currentColor" stroke="none" />
		<path d="M16 16c0-6 5-9 11-7-7 1-8 5-8 7" />
		<path d="M16 16c0 6-5 9-11 7 7-1 8-5 8-7" />
		<path d="M16 16c4.4-4.2 9.8-3 13 2-5-4-8.6-3.4-10.4-2.4" opacity="0.65" />
		<path d="M16 16c-4.4 4.2-9.8 3-13-2 5 4 8.6 3.4 10.4 2.4" opacity="0.65" />
	{:else if space.kind === 'anomaly'}
		<path d="M16 5l9 16H7z" />
		<path d="M16 12v6" />
		<path d="M4 9l3 2M28 9l-3 2M16 25v3" opacity="0.8" />
	{:else if space.kind === 'subspace'}
		<path d="M7 21a9 9 0 0 1 14-7l-8 9z" />
		<path d="M13 23l-4 5M21 14l4-3" />
		<path d="M22 7a6 6 0 0 1 3 3M21 3.5a9.5 9.5 0 0 1 5.5 5.5" opacity="0.8" />
	{:else if variant === 'crescent'}
		<path d="M19.5 4.5a12 12 0 1 0 8 20.6A13.5 13.5 0 0 1 19.5 4.5z" />
		<circle cx="12" cy="12" r="1.6" opacity="0.7" />
		<circle cx="10" cy="19" r="1.1" opacity="0.7" />
	{:else if variant === 'ringed'}
		<circle cx="16" cy="15" r="6.5" />
		<path d="M11.5 13c2.6 1.4 6.4 1.4 9 0M11 17c3 1.6 7 1.6 10 0" opacity="0.7" />
		<ellipse cx="16" cy="15.5" rx="13" ry="4" transform="rotate(-16 16 15.5)" />
	{:else}
		<circle cx="16" cy="16" r="8" />
		<path d="M9.6 13.2c3.4 1.8 9.4 1.8 12.8 0M8.4 18.4c4.4 2.2 10.8 2.2 15.2 0" opacity="0.7" />
		<circle cx="21" cy="11" r="1.3" fill="currentColor" stroke="none" opacity="0.55" />
	{/if}
</svg>

<style>
	.emblem-svg {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>