<script lang="ts">
	import type { Space } from '$lib/engine/types';

	let { space }: { space: Space } = $props();
</script>

{#if space.kind === 'earth'}
	<svg viewBox="0 0 32 32" aria-hidden="true" class="h-full w-full">
		<circle cx="16" cy="16" r="8" fill="none" stroke="var(--corner-earth)" stroke-width="2" />
		<ellipse cx="16" cy="16" rx="13" ry="4.5" fill="none" stroke="var(--corner-earth)" stroke-width="1.4" transform="rotate(-20 16 16)" />
		<circle cx="11" cy="13" r="1.6" fill="var(--corner-earth)" opacity="0.8" />
	</svg>
{:else if space.kind === 'wormhole'}
	<svg viewBox="0 0 32 32" aria-hidden="true" class="h-full w-full">
		<circle cx="16" cy="16" r="11" fill="none" stroke="var(--signal-violet)" stroke-width="2" stroke-dasharray="5 3" />
		<circle cx="16" cy="16" r="6.5" fill="none" stroke="var(--signal-ion)" stroke-width="1.6" />
		<circle cx="16" cy="16" r="2.4" fill="var(--signal-violet)" />
	</svg>
{:else if space.kind === 'blackhole'}
	<svg viewBox="0 0 32 32" aria-hidden="true" class="h-full w-full">
		<circle cx="16" cy="16" r="5.5" fill="#05070d" stroke="var(--signal-crimson)" stroke-width="1.6" />
		<ellipse cx="16" cy="16" rx="13" ry="4" fill="none" stroke="var(--signal-amber)" stroke-width="1.8" transform="rotate(-24 16 16)" />
		<ellipse cx="16" cy="16" rx="9" ry="2.6" fill="none" stroke="var(--signal-crimson)" stroke-width="1" transform="rotate(-24 16 16)" />
	</svg>
{:else if space.kind === 'galaxy'}
	<svg viewBox="0 0 32 32" aria-hidden="true" class="h-full w-full">
		<path d="M16 16 m-10 0 a10 10 0 1 1 10 10 a7 7 0 1 0 -7 -7 a4.5 4.5 0 1 1 4.5 -4.5" fill="none" stroke="var(--space-galaxy)" stroke-width="1.8" stroke-linecap="round" />
		<circle cx="16" cy="16" r="2" fill="var(--space-galaxy)" />
	</svg>
{:else if space.kind === 'anomaly'}
	<svg viewBox="0 0 32 32" aria-hidden="true" class="h-full w-full">
		<path d="M16 4 L19 14 L28 16 L19 18 L16 28 L13 18 L4 16 L13 14 Z" fill="none" stroke="var(--space-anomaly)" stroke-width="1.8" stroke-linejoin="round" />
		<circle cx="16" cy="16" r="2.4" fill="var(--space-anomaly)" />
	</svg>
{:else if space.kind === 'subspace'}
	<svg viewBox="0 0 32 32" aria-hidden="true" class="h-full w-full">
		<path d="M6 22 A12 12 0 0 1 26 22 L22 22 A8 8 0 0 0 10 22 Z" fill="none" stroke="var(--space-subspace)" stroke-width="1.8" />
		<path d="M16 22 L16 12" stroke="var(--space-subspace)" stroke-width="1.8" />
		<circle cx="16" cy="11" r="2" fill="var(--space-subspace)" />
		<path d="M16 4 L18 8 L14 8 Z" fill="var(--space-subspace)" />
	</svg>
{:else if space.name === 'The Moon'}
	<svg viewBox="0 0 32 32" aria-hidden="true" class="h-full w-full">
		<path d="M21 4 A13 13 0 1 0 28 22 A10 10 0 0 1 21 4 Z" fill="none" stroke="var(--sector-home-orbit)" stroke-width="1.8" />
		<circle cx="13" cy="17" r="1.6" fill="var(--sector-home-orbit)" opacity="0.7" />
		<circle cx="17" cy="11" r="1.2" fill="var(--sector-home-orbit)" opacity="0.7" />
	</svg>
{:else if space.name === 'Saturn' || space.name === 'Titan'}
	<svg viewBox="0 0 32 32" aria-hidden="true" class="h-full w-full">
		<circle cx="16" cy="16" r="6.5" fill="none" stroke="var(--sector-ringed-sector)" stroke-width="1.8" />
		<ellipse cx="16" cy="16" rx="12.5" ry="4" fill="none" stroke="var(--sector-ringed-sector)" stroke-width="1.4" transform="rotate(-18 16 16)" />
	</svg>
{:else}
	<svg viewBox="0 0 32 32" aria-hidden="true" class="h-full w-full">
		<circle cx="16" cy="16" r="9" fill="none" stroke="var(--signal-ion)" stroke-width="1.8" />
		<circle cx="12" cy="13" r="2.2" fill="var(--signal-ion)" opacity="0.65" />
		<circle cx="19" cy="19" r="1.5" fill="var(--signal-ion)" opacity="0.5" />
		<circle cx="16" cy="16" r="11.5" fill="none" stroke="var(--signal-ion)" stroke-width="0.8" opacity="0.35" stroke-dasharray="2 3" />
	</svg>
{/if}
