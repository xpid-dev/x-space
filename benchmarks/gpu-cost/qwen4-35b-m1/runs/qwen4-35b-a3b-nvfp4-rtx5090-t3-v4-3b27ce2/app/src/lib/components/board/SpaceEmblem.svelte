<script lang="ts">
	import type { SectorId, SpaceKind } from '$lib/engine/types';

	let { kind, sector }: { kind: SpaceKind; sector?: SectorId } = $props();

	// Resolve the accent color for this space kind.
	function accent(): string {
		switch (kind) {
			case 'earth':
				return 'var(--corner-earth)';
			case 'wormhole':
				return 'var(--corner-wormhole)';
			case 'blackhole':
				return 'var(--corner-blackhole)';
			case 'galaxy':
				return 'var(--space-galaxy)';
			case 'anomaly':
				return 'var(--space-anomaly)';
			case 'subspace':
				return 'var(--space-subspace)';
			case 'property':
				return sector ? `var(--sector-${sector})` : 'var(--signal-ion)';
		}
	}
</script>

{#if kind === 'earth'}
	<svg viewBox="0 0 24 24" fill="none" stroke={accent()} stroke-width="1.5" aria-hidden="true">
		<circle cx="12" cy="12" r="6" />
		<path d="M3 14c3 2.5 15 2.5 18 0" stroke-linecap="round" />
		<path d="M9.5 8.5c1.5 1 3.5 1 5 0M9 12h6" stroke-linecap="round" opacity="0.7" />
	</svg>
{:else if kind === 'wormhole'}
	<svg viewBox="0 0 24 24" fill="none" stroke={accent()} stroke-width="1.5" aria-hidden="true">
		<path d="M12 4a8 8 0 0 1 8 8" stroke-linecap="round" />
		<path d="M12 8a4 4 0 0 1 4 4" stroke-linecap="round" />
		<circle cx="12" cy="12" r="1.4" fill={accent()} stroke="none" />
		<path d="M12 20a8 8 0 0 1-8-8" stroke-linecap="round" />
		<path d="M12 16a4 4 0 0 1-4-4" stroke-linecap="round" />
	</svg>
{:else if kind === 'blackhole'}
	<svg viewBox="0 0 24 24" fill="none" stroke={accent()} stroke-width="1.5" aria-hidden="true">
		<circle cx="12" cy="12" r="4" fill="#060a13" />
		<ellipse cx="12" cy="12" rx="9" ry="3.4" stroke="var(--signal-amber)" opacity="0.9" />
		<path d="M12 3v2M12 19v2" stroke-linecap="round" opacity="0.6" />
	</svg>
{:else if kind === 'galaxy'}
	<svg viewBox="0 0 24 24" fill="none" stroke={accent()} stroke-width="1.5" aria-hidden="true">
		<path d="M12 12c0-4 3-6 7-5-1 4-4 5-7 5Z" />
		<path d="M12 12c0 4-3 6-7 5 1-4 4-5 7-5Z" />
		<circle cx="12" cy="12" r="1.3" fill={accent()} stroke="none" />
	</svg>
{:else if kind === 'anomaly'}
	<svg viewBox="0 0 24 24" fill="none" stroke={accent()} stroke-width="1.5" aria-hidden="true">
		<path d="M12 3 5 19h14L12 3Z" stroke-linejoin="round" />
		<path d="M12 9v5" stroke-linecap="round" />
		<circle cx="12" cy="16.6" r="0.9" fill={accent()} stroke="none" />
	</svg>
{:else if kind === 'subspace'}
	<svg viewBox="0 0 24 24" fill="none" stroke={accent()} stroke-width="1.5" aria-hidden="true">
		<path d="M5 13a7 7 0 0 1 10-6" stroke-linecap="round" />
		<path d="M7 15a4.5 4.5 0 0 1 6.5-4" stroke-linecap="round" opacity="0.7" />
		<circle cx="16.5" cy="15.5" r="2" />
		<path d="M16.5 17.5V21M13 21h7" stroke-linecap="round" />
	</svg>
{:else}
	<!-- property: planet silhouette tinted by sector ribbon -->
	<svg viewBox="0 0 24 24" fill="none" stroke={accent()} stroke-width="1.5" aria-hidden="true">
		<circle cx="12" cy="12" r="6" />
		{#if sector === 'ringed-sector'}
			<ellipse cx="12" cy="12" rx="10" ry="3" opacity="0.85" />
		{:else if sector === 'home-orbit'}
			<path d="M9 9.5a3.4 3.4 0 0 0 0 5 4.6 4.6 0 0 1 0-5Z" fill={accent()} stroke="none" opacity="0.9" />
			<circle cx="12" cy="12" r="6" />
		{:else if sector === 'ice-giants'}
			<path d="M7.5 10.5h9M7.5 13.5h9" stroke-linecap="round" opacity="0.7" />
		{:else if sector === 'kuiper-edge'}
			<circle cx="9.6" cy="10.4" r="1.1" opacity="0.8" />
			<circle cx="14" cy="13.6" r="1.6" opacity="0.8" />
		{:else}
			<path d="M6.8 10.2c3 1.6 7.4 1.6 10.4 0" stroke-linecap="round" opacity="0.7" />
		{/if}
	</svg>
{/if}