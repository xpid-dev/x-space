<script lang="ts">
	import type { Space } from '$lib/engine/types';

	let { space }: { space: Space } = $props();
</script>

{#if space.kind === 'corner' && space.corner === 'earth'}
	<!-- Earth: grant-ringed orb -->
	<svg viewBox="0 0 24 24" class="emblem" aria-hidden="true">
		<circle cx="12" cy="12" r="6.5" fill="var(--sector)" opacity="0.9" />
		<ellipse cx="12" cy="12" rx="10" ry="3.6" fill="none" stroke="var(--sector)" stroke-width="1.2" transform="rotate(-18 12 12)" />
	</svg>
{:else if space.kind === 'corner' && space.corner === 'black-hole'}
	<!-- Black Hole: accretion disk -->
	<svg viewBox="0 0 24 24" class="emblem" aria-hidden="true">
		<ellipse cx="12" cy="12" rx="9.5" ry="4" fill="none" stroke="var(--sector)" stroke-width="1.4" />
		<circle cx="12" cy="12" r="4.2" fill="#060a13" stroke="var(--sector)" stroke-width="1" />
		<path d="M12 3.2 L12 6 M12 18 L12 20.8" stroke="var(--sector)" stroke-width="1.2" />
	</svg>
{:else if space.kind === 'corner'}
	<!-- Wormhole: linked vortex -->
	<svg viewBox="0 0 24 24" class="emblem" aria-hidden="true">
		<path d="M12 3 C18 7 18 12 12 12 C6 12 6 17 12 21" fill="none" stroke="var(--sector)" stroke-width="1.6" stroke-linecap="round" />
		<circle cx="12" cy="12" r="1.6" fill="var(--sector)" />
	</svg>
{:else if space.kind === 'galaxy'}
	<!-- Galaxy: spiral gate -->
	<svg viewBox="0 0 24 24" class="emblem" aria-hidden="true">
		<path d="M12 4 C17 4 20 8 18 12 C16 16 10 16 9 12 C8 8 12 6 14 8" fill="none" stroke="var(--sector)" stroke-width="1.5" stroke-linecap="round" />
		<circle cx="12" cy="12" r="1.4" fill="var(--sector)" />
	</svg>
{:else if space.kind === 'card' && space.deck === 'anomaly'}
	<!-- Cosmic Anomaly: flare prism -->
	<svg viewBox="0 0 24 24" class="emblem" aria-hidden="true">
		<path d="M12 3 L20 19 L4 19 Z" fill="none" stroke="var(--sector)" stroke-width="1.5" stroke-linejoin="round" />
		<path d="M12 9 L12 15" stroke="var(--sector)" stroke-width="1.4" stroke-linecap="round" />
	</svg>
{:else if space.kind === 'card'}
	<!-- Subspace Transmission: signal dish -->
	<svg viewBox="0 0 24 24" class="emblem" aria-hidden="true">
		<path d="M5 15 A8 8 0 0 1 19 15" fill="none" stroke="var(--sector)" stroke-width="1.5" />
		<path d="M12 15 L12 8" stroke="var(--sector)" stroke-width="1.3" />
		<circle cx="12" cy="6.4" r="1.5" fill="var(--sector)" />
		<path d="M8 19 L16 19" stroke="var(--sector)" stroke-width="1.4" stroke-linecap="round" />
	</svg>
{:else}
	<!-- Property: orbital orb with band -->
	<svg viewBox="0 0 24 24" class="emblem" aria-hidden="true">
		<circle cx="12" cy="12" r="6" fill="var(--sector)" opacity="0.85" />
		<path d="M7.5 10.2 Q12 12.4 16.5 10.2" fill="none" stroke="#060a13" stroke-width="1.1" opacity="0.55" />
	</svg>
{/if}

<style>
	.emblem {
		width: 12px;
		height: 12px;
		flex-shrink: 0;
	}
</style>