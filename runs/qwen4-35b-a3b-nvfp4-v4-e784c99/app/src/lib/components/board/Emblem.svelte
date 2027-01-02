<script lang="ts">
	import type { Space } from '$lib/engine/types';

	let { space, size = 18 }: { space: Space; size?: number } = $props();
</script>

<svg
	width={size}
	height={size}
	viewBox="0 0 24 24"
	fill="none"
	stroke="currentColor"
	stroke-width="1.6"
	stroke-linecap="round"
	stroke-linejoin="round"
	aria-hidden="true"
	focusable="false"
>
	{#if space.kind === 'earth'}
		<circle cx="12" cy="12" r="6.4" />
		<path d="M5.9 9.6h12.2M5.9 14.4h12.2" opacity="0.75" />
		<ellipse cx="12" cy="12" rx="10" ry="3.6" opacity="0.9" transform="rotate(-18 12 12)" />
	{:else if space.kind === 'wormhole'}
		<circle cx="12" cy="12" r="8.6" opacity="0.55" />
		<path d="M12 3.4a8.6 8.6 0 0 1 8.6 8.6" />
		<path d="M12 7.2a4.8 4.8 0 0 0-4.8 4.8A4.8 4.8 0 0 0 12 16.8" />
		<circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
	{:else if space.kind === 'blackhole'}
		<circle cx="12" cy="12" r="3.4" fill="currentColor" stroke="none" />
		<ellipse cx="12" cy="12" rx="9.4" ry="3.8" transform="rotate(-14 12 12)" />
		<path d="M4.2 8.2a9.4 3.8 0 0 1 3-1.6" opacity="0.7" />
	{:else if space.kind === 'galaxy'}
		<path d="M12 12c0-4.4 3.6-7.6 8-7.2-1.2 3.4-4 5.4-8 5.2" />
		<path d="M12 12c0 4.4-3.6 7.6-8 7.2 1.2-3.4 4-5.4 8-5.2" />
		<circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
	{:else if space.kind === 'card'}
		{#if space.deck === 'anomaly'}
			<path d="M12 4.5 19 18H5Z" />
			<path d="M12 1.6v2.2M4.6 8.2 6.4 9.4M19.4 8.2 17.6 9.4M2.8 14h2M19.2 14h2" opacity="0.85" />
		{:else}
			<path d="M6.5 13.5a5.5 5.5 0 0 1 9-4.2" />
			<path d="M4.5 15.5 8 12l2.4 2.4Z" />
			<path d="M15.5 6.2a7.6 7.6 0 0 1 2.6 3.4M17.8 3.6a11 11 0 0 1 3.6 4.8" opacity="0.85" />
			<path d="M9.6 16.4 8 21" />
		{/if}
	{:else}
		{#if space.index === 27}
			<path d="M15.8 3.9a9 9 0 1 0 4.3 13.7A10.4 10.4 0 0 1 15.8 3.9Z" />
			<circle cx="9.2" cy="14.6" r="1.5" opacity="0.8" />
			<circle cx="13.4" cy="17.8" r="0.9" opacity="0.8" />
		{:else if space.index === 26}
			<path d="M12 3.6 19 8v8l-7 4.4L5 16V8Z" />
			<circle cx="12" cy="12" r="2.6" />
			<path d="M12 3.6v5.8M12 14.6v5.8M5 8l4.6 2.6M19 8l-4.6 2.6" opacity="0.7" />
		{:else if space.group === 'ringed-sector'}
			<circle cx="12" cy="12" r="5.4" />
			<ellipse cx="12" cy="12" rx="9.6" ry="3.2" transform="rotate(-16 12 12)" />
		{:else}
			<circle cx="12" cy="12" r="6.6" />
			<path d="M5.8 10.2c2.4 1.4 10 1.4 12.4 0M6.4 14.4c2.2-1.2 9-1.2 11.2 0" opacity="0.75" />
			{#if space.group === 'jovian-system'}
				<circle cx="15" cy="13.6" r="1.3" opacity="0.9" />
			{/if}
			{#if space.group === 'ice-giants'}
				<path d="M12 2.6v2.4M12 19v2.4M3.8 12h2.4M17.8 12h2.4" opacity="0.7" />
			{/if}
		{/if}
	{/if}
</svg>
