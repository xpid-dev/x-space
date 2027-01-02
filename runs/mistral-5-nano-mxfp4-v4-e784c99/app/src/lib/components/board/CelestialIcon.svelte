<script lang="ts">
	import type { Space } from '$lib/engine/types';

	let { space }: { space: Space } = $props();
</script>

<svg class="celestial-icon" viewBox="0 0 40 40" aria-hidden="true">
	{#if space.kind === 'corner'}
		{#if space.corner === 'earth'}
			<circle cx="20" cy="20" r="10" fill="var(--corner-earth)" opacity=".28" />
			<circle cx="20" cy="20" r="10" fill="none" stroke="var(--corner-earth)" stroke-width="2" />
			<ellipse cx="20" cy="20" rx="17" ry="6" fill="none" stroke="var(--corner-earth)" stroke-width="1.5" transform="rotate(-25 20 20)" />
			<path d="M14 17h12M20 11v18" stroke="var(--corner-earth)" stroke-width="1.5" />
		{:else if space.corner === 'black-hole'}
			<circle cx="20" cy="20" r="6" fill="#060a13" stroke="var(--corner-blackhole)" stroke-width="2" />
			<ellipse cx="20" cy="20" rx="17" ry="5" fill="none" stroke="var(--signal-amber)" stroke-width="2" transform="rotate(-20 20 20)" />
			<path d="M5 25Q20 34 35 15" fill="none" stroke="var(--corner-blackhole)" stroke-width="1.5" />
		{:else}
			<ellipse cx="20" cy="20" rx="15" ry="8" fill="none" stroke="var(--corner-wormhole)" stroke-width="2" transform="rotate(35 20 20)" />
			<ellipse cx="20" cy="20" rx="15" ry="8" fill="none" stroke="var(--signal-ion)" stroke-width="1.5" transform="rotate(-35 20 20)" />
			<circle cx="20" cy="20" r="3" fill="var(--signal-ion)" />
		{/if}
	{:else if space.kind === 'galaxy'}
		<path d="M20 20c-8-8-15 2-8 8 9 8 22-2 17-12-5-11-23-9-25 3" fill="none" stroke="var(--space-galaxy)" stroke-width="2" stroke-linecap="round" />
		<path d="M20 20c7 5 12-3 7-7" fill="none" stroke="var(--signal-ion)" stroke-width="1.5" stroke-linecap="round" />
		<circle cx="20" cy="20" r="2.5" fill="var(--space-galaxy)" />
	{:else if space.kind === 'card'}
		{#if space.deck === 'anomaly'}
			<path d="M20 4 34 31H6Z" fill="var(--space-anomaly)" opacity=".2" stroke="var(--space-anomaly)" stroke-width="2" />
			<path d="M20 9v12M20 25v3M12 20h5M24 20h5" stroke="var(--space-anomaly)" stroke-width="2" stroke-linecap="round" />
		{:else}
			<path d="M8 27Q20 8 32 27M12 27Q20 15 28 27M20 13v20M12 34h16" fill="none" stroke="var(--space-subspace)" stroke-width="2" stroke-linecap="round" />
			<circle cx="20" cy="12" r="2.5" fill="var(--space-subspace)" />
		{/if}
	{:else if space.name === 'The Moon'}
		<path d="M27 5A15 15 0 1 0 34 31 13 13 0 0 1 27 5Z" fill="var(--sector-home-orbit)" opacity=".35" stroke="var(--sector-home-orbit)" stroke-width="2" />
		<circle cx="15" cy="17" r="2" fill="var(--sector-home-orbit)" />
		<circle cx="18" cy="27" r="1.5" fill="var(--sector-home-orbit)" />
	{:else if space.group === 'ringed-sector'}
		<circle cx="20" cy="20" r="10" fill="var(--space-accent)" opacity=".25" stroke="var(--space-accent)" stroke-width="2" />
		<ellipse cx="20" cy="20" rx="18" ry="5" fill="none" stroke="var(--space-accent)" stroke-width="2" transform="rotate(-18 20 20)" />
	{:else}
		<circle cx="20" cy="20" r="11" fill="var(--space-accent)" opacity=".22" stroke="var(--space-accent)" stroke-width="2" />
		<path d="M12 16h5M23 25h5M18 11v4" stroke="var(--space-accent)" stroke-width="2" stroke-linecap="round" />
		<circle cx="25" cy="14" r="2" fill="var(--space-accent)" opacity=".7" />
	{/if}
</svg>

<style>
	.celestial-icon {
		display: block;
		width: 100%;
		height: 100%;
		overflow: visible;
	}
</style>
