<script lang="ts">
	import type { Space } from '$lib/engine/types';

	let { space }: { space: Space } = $props();
</script>

{#if space.kind === 'earth'}
	<svg viewBox="0 0 24 24" aria-hidden="true" class="h-6 w-6">
		<circle cx="12" cy="12" r="6" fill="none" stroke="var(--corner-earth)" stroke-width="1.6" />
		<ellipse cx="12" cy="12" rx="10" ry="3.4" fill="none" stroke="var(--corner-earth)" stroke-width="1.2" transform="rotate(-18 12 12)" />
		<circle cx="12" cy="12" r="2" fill="var(--corner-earth)" />
	</svg>
{:else if space.kind === 'wormhole'}
	<svg viewBox="0 0 24 24" aria-hidden="true" class="h-6 w-6">
		<ellipse cx="12" cy="12" rx="9" ry="5" fill="none" stroke="var(--signal-violet)" stroke-width="1.6" transform="rotate(-24 12 12)" />
		<ellipse cx="12" cy="12" rx="5.5" ry="3" fill="none" stroke="var(--signal-ion)" stroke-width="1.4" transform="rotate(-24 12 12)" />
		<circle cx="12" cy="12" r="1.6" fill="var(--signal-violet)" />
	</svg>
{:else if space.kind === 'blackhole'}
	<svg viewBox="0 0 24 24" aria-hidden="true" class="h-6 w-6">
		<circle cx="12" cy="12" r="3.4" fill="#000" stroke="var(--corner-blackhole)" stroke-width="1.6" />
		<ellipse cx="12" cy="12" rx="9.5" ry="3.6" fill="none" stroke="var(--signal-amber)" stroke-width="1.4" transform="rotate(-14 12 12)" />
		<ellipse cx="12" cy="12" rx="7" ry="2.4" fill="none" stroke="var(--corner-blackhole)" stroke-width="1" transform="rotate(-14 12 12)" />
	</svg>
{:else if space.kind === 'galaxy'}
	<svg viewBox="0 0 24 24" aria-hidden="true" class="h-6 w-6">
		<path d="M12 3a9 9 0 1 0 9 9" fill="none" stroke="var(--space-galaxy)" stroke-width="1.6" />
		<path d="M12 7.5A4.5 4.5 0 1 0 16.5 12" fill="none" stroke="var(--space-galaxy)" stroke-width="1.3" />
		<circle cx="12" cy="12" r="1.8" fill="var(--space-galaxy)" />
	</svg>
{:else if space.kind === 'anomaly'}
	<svg viewBox="0 0 24 24" aria-hidden="true" class="h-6 w-6">
		<path d="M12 3 20 19H4Z" fill="none" stroke="var(--space-anomaly)" stroke-width="1.6" stroke-linejoin="round" />
		<path d="M12 10v4" stroke="var(--space-anomaly)" stroke-width="1.6" />
		<circle cx="12" cy="16.6" r="1" fill="var(--space-anomaly)" />
	</svg>
{:else if space.kind === 'subspace'}
	<svg viewBox="0 0 24 24" aria-hidden="true" class="h-6 w-6">
		<path d="M5 16a10 10 0 0 1 14 0" fill="none" stroke="var(--space-subspace)" stroke-width="1.5" />
		<path d="M8 12.5a6.4 6.4 0 0 1 8 0" fill="none" stroke="var(--space-subspace)" stroke-width="1.5" />
		<circle cx="12" cy="17" r="1.6" fill="var(--space-subspace)" />
		<path d="M12 17v4" stroke="var(--space-subspace)" stroke-width="1.5" />
	</svg>
{:else if space.name === 'Saturn'}
	<svg viewBox="0 0 24 24" aria-hidden="true" class="h-6 w-6">
		<circle cx="12" cy="12" r="4.4" fill="none" stroke="var(--sector-ringed-sector)" stroke-width="1.6" />
		<ellipse cx="12" cy="12" rx="9.4" ry="3" fill="none" stroke="var(--sector-ringed-sector)" stroke-width="1.2" />
	</svg>
{:else}
	<svg viewBox="0 0 24 24" aria-hidden="true" class="h-6 w-6">
		<circle cx="12" cy="12" r="6.4" fill="none" stroke="currentColor" stroke-width="1.5" />
		<circle cx="10" cy="10" r="1.2" fill="currentColor" opacity="0.55" />
		<circle cx="13.6" cy="14" r="0.9" fill="currentColor" opacity="0.45" />
	</svg>
{/if}
