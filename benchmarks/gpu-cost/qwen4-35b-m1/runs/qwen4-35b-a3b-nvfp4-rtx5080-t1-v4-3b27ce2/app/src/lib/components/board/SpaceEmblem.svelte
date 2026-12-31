<script lang="ts">
	/**
	 * Bespoke celestial emblem per space (DESIGN-BRIEF §4): geometric
	 * stroke-consistent SVG marks — no emoji, no generic placeholders.
	 * Rendered in currentColor so the tile ribbon tints it.
	 */
	import type { SectorId, Space } from '$lib/engine/types';

	let { space, size = '100%' }: { space: Space; size?: string | number } = $props();

	const sector: SectorId | null = $derived(space.kind === 'property' ? space.sector : null);
</script>

<svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
	{#if space.kind === 'corner' && space.cornerId === 'earth'}
		<circle cx="12" cy="12" r="5" stroke="currentColor" stroke-width="1.6" />
		<ellipse cx="12" cy="12" rx="9.5" ry="3.6" stroke="currentColor" stroke-width="1.2" transform="rotate(-18 12 12)" />
		<path d="M12 3.4 L12 5.4 M12 18.6 L12 20.6" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
	{:else if space.kind === 'corner' && (space.cornerId === 'wormhole-alpha' || space.cornerId === 'wormhole-beta')}
		<path d="M12 3.5 A8.5 8.5 0 1 1 3.5 12" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
		<path d="M12 7 A5 5 0 1 0 17 12" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
		<circle cx="12" cy="12" r="1.6" fill="currentColor" />
	{:else if space.kind === 'corner'}
		<!-- Black Hole: accretion disk + photon ring -->
		<ellipse cx="12" cy="12" rx="9.5" ry="3.8" stroke="currentColor" stroke-width="1.5" />
		<circle cx="12" cy="12" r="4.4" fill="currentColor" opacity="0.25" />
		<circle cx="12" cy="12" r="4.4" stroke="currentColor" stroke-width="1.4" />
		<path d="M4.5 8.6 A9.5 3.8 0 0 1 19.5 8.6" stroke="currentColor" stroke-width="1.1" opacity="0.7" />
	{:else if space.kind === 'galaxy'}
		<path d="M12 12 A7.5 7.5 0 0 1 19.5 4.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
		<path d="M12 12 A7.5 7.5 0 0 1 4.5 19.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
		<path d="M12 12 A4 4 0 0 0 16 8" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" opacity="0.75" />
		<circle cx="12" cy="12" r="1.8" fill="currentColor" />
	{:else if space.kind === 'anomaly-card'}
		<path d="M12 3.5 L20 18 L4 18 Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
		<path d="M12 8 L12 13.5 M9.5 10.8 L14.5 10.8" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" />
		<path d="M12 3.5 L12 1.6 M19 6 L20.4 4.6 M5 6 L3.6 4.6" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" />
	{:else if space.kind === 'subspace-card'}
		<path d="M5 15 A7 7 0 0 1 19 15" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
		<path d="M12 15 L12 8.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" />
		<circle cx="12" cy="7" r="1.4" fill="currentColor" />
		<path d="M8.5 19 L15.5 19 M10 21.5 L14 21.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" />
		<path d="M7.5 11.5 A6 6 0 0 1 9 8.8 M16.5 11.5 A6 6 0 0 0 15 8.8" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" opacity="0.7" />
	{:else if sector === 'inner-rock'}
		<circle cx="12" cy="12" r="6.5" stroke="currentColor" stroke-width="1.5" />
		<circle cx="9.8" cy="10" r="1.3" stroke="currentColor" stroke-width="1" />
		<circle cx="14" cy="14" r="1" stroke="currentColor" stroke-width="1" />
	{:else if sector === 'red-frontier'}
		<circle cx="12" cy="13" r="6" stroke="currentColor" stroke-width="1.5" />
		<path d="M9 9.5 L12 4.5 L15 9.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
	{:else if sector === 'asteroid-belt'}
		<circle cx="12" cy="12" r="4.6" stroke="currentColor" stroke-width="1.5" />
		<circle cx="5.5" cy="8" r="1.1" fill="currentColor" />
		<circle cx="18.5" cy="7" r="1.3" fill="currentColor" />
		<circle cx="17.5" cy="17.5" r="1" fill="currentColor" />
		<circle cx="6" cy="16.5" r="0.9" fill="currentColor" />
	{:else if sector === 'jovian-system'}
		<circle cx="12" cy="12" r="7" stroke="currentColor" stroke-width="1.5" />
		<path d="M5.6 9.8 L18.4 9.8 M5.6 14.2 L18.4 14.2" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" />
		<circle cx="15" cy="12" r="1.2" fill="currentColor" opacity="0.8" />
	{:else if sector === 'ringed-sector'}
		<circle cx="12" cy="12" r="5" stroke="currentColor" stroke-width="1.5" />
		<ellipse cx="12" cy="12" rx="9.5" ry="3" stroke="currentColor" stroke-width="1.3" transform="rotate(-16 12 12)" />
	{:else if sector === 'ice-giants'}
		<circle cx="12" cy="12" r="6.5" stroke="currentColor" stroke-width="1.5" />
		<path d="M12 5.5 L12 18.5 M8.6 7.4 L15.4 16.6 M15.4 7.4 L8.6 16.6" stroke="currentColor" stroke-width="1" stroke-linecap="round" opacity="0.8" />
	{:else if sector === 'kuiper-edge'}
		<circle cx="12" cy="12" r="4.4" stroke="currentColor" stroke-width="1.5" />
		<path d="M4 15.5 A9.5 9.5 0 0 1 20 15.5" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-dasharray="1.6 2.6" />
	{:else if sector === 'home-orbit'}
		<circle cx="10.5" cy="13.5" r="5.5" stroke="currentColor" stroke-width="1.5" />
		<circle cx="10.5" cy="13.5" r="1.4" fill="currentColor" opacity="0.7" />
		<circle cx="18.5" cy="6" r="2" stroke="currentColor" stroke-width="1.3" />
	{:else}
		<circle cx="12" cy="12" r="6" stroke="currentColor" stroke-width="1.5" />
	{/if}
</svg>