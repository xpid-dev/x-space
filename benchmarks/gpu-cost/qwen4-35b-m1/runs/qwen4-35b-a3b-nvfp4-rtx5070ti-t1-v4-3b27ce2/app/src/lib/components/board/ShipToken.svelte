<script lang="ts">
	import type { HullId } from '$lib/engine/types';

	let {
		hull,
		color,
		class: className = ''
	}: {
		hull: HullId;
		color: string;
		class?: string;
	} = $props();

	/**
	 * Bespoke fleet silhouettes (no emoji, no unlabeled circles) — stroke-consistent
	 * geometric hull classes per DESIGN-BRIEF §4:
	 * vanguard delta interceptor · cassini dish probe · helios solar clipper · aegis hex cruiser.
	 */
	const hulls: Record<HullId, { label: string; art: string }> = {
		vanguard: {
			label: 'Vanguard delta-wing interceptor',
			art: 'M16 3 L26 25 L16 20 L6 25 Z M16 8 L16 17'
		},
		cassini: {
			label: 'Cassini dish-array probe',
			art: 'M16 4 A9 9 0 0 1 25 13 L16 13 Z M16 4 A9 9 0 0 0 7 13 L16 13 M16 13 L16 22 M11 27 L21 27 M16 22 L16 27'
		},
		helios: {
			label: 'Helios twin-nacelle solar clipper',
			art: 'M13 6 L19 6 L19 24 L13 24 Z M6 9 L10 9 L10 21 L6 21 Z M22 9 L26 9 L26 21 L22 21 Z M10 12 L13 12 M19 12 L22 12 M10 18 L13 18 M19 18 L22 18'
		},
		aegis: {
			label: 'Aegis armored hexagonal cruiser',
			art: 'M16 3 L27 9.5 L27 22.5 L16 29 L5 22.5 L5 9.5 Z M16 10 L21.5 13.5 L21.5 18.5 L16 22 L10.5 18.5 L10.5 13.5 Z'
		}
	};

	const spec = $derived(hulls[hull]);
</script>

<svg
	viewBox="0 0 32 32"
	width="100%"
	height="100%"
	role="img"
	aria-label={spec.label}
	class={className}
	fill="none"
	stroke-linecap="round"
	stroke-linejoin="round"
>
	<title>{spec.label}</title>
	<!-- engine glow -->
	<circle cx="16" cy="27" r="2.4" fill={color} opacity="0.28" />
	<!-- hull body fill wash -->
	<path d={spec.art} stroke={color} stroke-width="1.8" fill={color} fill-opacity="0.16" />
	<!-- specular top-edge highlight -->
	<path d={spec.art} stroke="rgba(233,238,251,0.5)" stroke-width="0.6" />
</svg>