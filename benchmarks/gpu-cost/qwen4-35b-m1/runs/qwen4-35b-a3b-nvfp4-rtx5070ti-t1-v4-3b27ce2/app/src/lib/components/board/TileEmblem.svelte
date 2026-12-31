<script lang="ts">
	import type { Space } from '$lib/engine/types';

	let { space, class: className = '' }: { space: Space; class?: string } = $props();

	/**
	 * Bespoke geometric celestial emblems (stroke-consistent, 24×24 grid) —
	 * no emoji per DESIGN-BRIEF §4. Properties carry a sector-specific planet
	 * detail; corners/specials carry their mechanic signature.
	 */
	const emblem = $derived.by(() => {
		switch (space.kind) {
			case 'earth':
				return { label: 'Earth — orbital grant rings', art: 'M12 5 A7 7 0 1 1 12 19 A7 7 0 1 1 12 5 M3 12 C3 9.5 7 8 12 8 C17 8 21 9.5 21 12 C21 14.5 17 16 12 16 C7 16 3 14.5 3 12' };
			case 'wormhole':
				return { label: 'Wormhole — linked vortex gate', art: 'M12 4 A8 8 0 1 1 4 12 M12 8 A4 4 0 1 0 8 12 M12 12 A0.5 0.5 0 1 1 12 12.01 M20 12 A8 8 0 0 1 12 20' };
			case 'blackhole':
				return { label: 'Black Hole — accretion disk', art: 'M12 8.5 A3.5 3.5 0 1 1 12 15.5 A3.5 3.5 0 1 1 12 8.5 M2.5 12 C2.5 9.8 6.8 8 12 8 C17.2 8 21.5 9.8 21.5 12 C21.5 14.2 17.2 16 12 16 C6.8 16 2.5 14.2 2.5 12' };
			case 'galaxy':
				return { label: `${space.name} galaxy — spiral warp gate`, art: 'M12 12 C12 8 15 6 18 7 C21 8 21.5 11 20 13 M12 12 C12 16 9 18 6 17 C3 16 2.5 13 4 11 M12 11.2 A0.8 0.8 0 1 1 12 12.8' };
			case 'card':
				return space.deck === 'cosmic-anomaly'
					? { label: 'Cosmic Anomaly — solar flare prism', art: 'M12 4 L19 18 L5 18 Z M12 4 L12 18 M12 18 L8 21 M12 18 L16 21 M4 8 L7 10 M20 8 L17 10' }
					: { label: 'Subspace Transmission — signal dish', art: 'M5 15 A7 7 0 0 1 19 15 M12 15 L12 20 M8 20 L16 20 M12 8 L12 4 M9 6 L12 4 L15 6' };
			case 'property':
				return propertyEmblem(space.name, space.sector);
		}
	});

	function propertyEmblem(name: string, sector: string): { label: string; art: string } {
		const planet = 'M12 5.5 A6.5 6.5 0 1 1 12 18.5 A6.5 6.5 0 1 1 12 5.5';
		switch (sector) {
			case 'inner-rock':
				return { label: `${name} — cratered rock world`, art: `${planet} M9.5 10 A1 1 0 1 1 9.5 10.01 M14 13.5 A1.4 1.4 0 1 1 14 13.51` };
			case 'red-frontier':
				return { label: `${name} — dune-scoured frontier`, art: `${planet} M6.5 10.5 L17.5 10.5 M7.5 14 L16.5 14` };
			case 'asteroid-belt':
				return { label: `${name} — belt-swept world`, art: `${planet} M3.5 15 C6 13.5 18 9 20.5 8 M5 9.5 A0.7 0.7 0 1 1 5 9.51 M19 15 A0.7 0.7 0 1 1 19 15.01` };
			case 'jovian-system':
				return { label: `${name} — banded gas giant`, art: `${planet} M6 9.5 L18 9.5 M5.8 13 L18.2 13 M6.5 16 L17.5 16` };
			case 'ringed-sector':
				return { label: `${name} — ringed orb`, art: `${planet} M2.5 14.5 C5 11 19 7 21.5 9.5 C23 11.5 12 17 4 16.5 C2.8 16.2 2.3 15.4 2.5 14.5` };
			case 'ice-giants':
				return { label: `${name} — cryo giant`, art: `${planet} M8 7.5 L8 5.5 M12 6.5 L12 4.5 M16 7.5 L16 5.5 M7 12 C9 13.5 15 13.5 17 12` };
			case 'kuiper-edge':
				return { label: `${name} — Kuiper edge world with companion`, art: `${planet} M19.5 6 A1.6 1.6 0 1 1 19.5 6.01 M17.8 7.6 L16.6 8.8` };
			default:
				return name === 'The Moon'
					? { label: 'The Moon — cratered crescent', art: 'M14 5 A7 7 0 1 0 14 19 A8.4 8.4 0 0 1 14 5 M10 10 A1 1 0 1 1 10 10.01 M12.5 14 A1.3 1.3 0 1 1 12.5 14.01' }
					: { label: `${name} — orbital gateway station`, art: `${planet} M12 5.5 L12 18.5 M5.5 12 L18.5 12 M12 3 L14 5 L12 7 L10 5 Z` };
		}
	}
</script>

<svg viewBox="0 0 24 24" role="img" aria-label={emblem.label} class={className} fill="none">
	<title>{emblem.label}</title>
	<path d={emblem.art} stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
</svg>