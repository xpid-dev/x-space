<script lang="ts">
	import type { HullId } from '$lib/engine/types';

	type Shape =
		| { kind: 'path'; d: string; fillOpacity?: number }
		| { kind: 'circle'; cx: number; cy: number; r: number; fillOpacity?: number };

	// Bespoke fleet hull silhouettes (DESIGN-BRIEF §4): Vanguard delta-wing
	// interceptor, Cassini dish-array probe, Helios twin-nacelle solar clipper,
	// Aegis armored hexagonal cruiser. Never emoji, never bare circles.
	const HULL_ART: Record<HullId, readonly Shape[]> = {
		0: [
			{ kind: 'path', d: 'M12 2.5 L19.5 19.5 L12 15.8 L4.5 19.5 Z', fillOpacity: 0.22 },
			{ kind: 'circle', cx: 12, cy: 10, r: 1.6, fillOpacity: 0.5 },
			{ kind: 'path', d: 'M12 15.8 V19' },
		],
		1: [
			{ kind: 'path', d: 'M5.5 10.5 A6.5 6.5 0 0 0 18.5 10.5', fillOpacity: 0.18 },
			{ kind: 'path', d: 'M5.5 10.5 H18.5' },
			{ kind: 'path', d: 'M12 10.5 V14.5' },
			{ kind: 'circle', cx: 12, cy: 5.6, r: 1.2, fillOpacity: 0.5 },
			{ kind: 'path', d: 'M12 5.6 V10.5' },
			{ kind: 'path', d: 'M9.8 14.5 H14.2 V20.5 H9.8 Z', fillOpacity: 0.22 },
			{ kind: 'path', d: 'M9.8 17.5 L6 20.5' },
			{ kind: 'path', d: 'M14.2 17.5 L18 20.5' },
		],
		2: [
			{ kind: 'path', d: 'M12 2.5 L14.6 8.6 L14.6 18.5 L9.4 18.5 L9.4 8.6 Z', fillOpacity: 0.22 },
			{ kind: 'path', d: 'M4 9.5 H7.5 V19 H4 Z', fillOpacity: 0.22 },
			{ kind: 'path', d: 'M16.5 9.5 H20 V19 H16.5 Z', fillOpacity: 0.22 },
			{ kind: 'path', d: 'M7.5 12.5 H9.4' },
			{ kind: 'path', d: 'M14.6 12.5 H16.5' },
			{ kind: 'circle', cx: 12, cy: 7, r: 1.1, fillOpacity: 0.5 },
		],
		3: [
			{
				kind: 'path',
				d: 'M12 2.5 L20 7.5 L20 16.5 L12 21.5 L4 16.5 L4 7.5 Z',
				fillOpacity: 0.22,
			},
			{ kind: 'circle', cx: 12, cy: 12, r: 3.1, fillOpacity: 0.35 },
			{ kind: 'path', d: 'M12 2.5 V5.4' },
			{ kind: 'path', d: 'M12 18.6 V21.5' },
			{ kind: 'path', d: 'M4 7.5 L6.6 9.1' },
			{ kind: 'path', d: 'M20 7.5 L17.4 9.1' },
		],
	};

	let { hull, class: className = '' }: { hull: HullId; class?: string } = $props();
	const art = $derived(HULL_ART[hull]);
</script>

<svg
	viewBox="0 0 24 24"
	fill="currentColor"
	stroke="currentColor"
	stroke-width="1.4"
	stroke-linecap="round"
	stroke-linejoin="round"
	aria-hidden="true"
	class={className}
>
	{#each art as shape (shape)}
		{#if shape.kind === 'path'}
			<path d={shape.d} fill-opacity={shape.fillOpacity ?? 0} />
		{:else}
			<circle cx={shape.cx} cy={shape.cy} r={shape.r} fill-opacity={shape.fillOpacity ?? 0} />
		{/if}
	{/each}
</svg>