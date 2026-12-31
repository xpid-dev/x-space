<script lang="ts">
	import type { EmblemId } from '$lib/engine/types';

	type Shape =
		| { kind: 'path'; d: string; fillOpacity?: number }
		| { kind: 'circle'; cx: number; cy: number; r: number; fillOpacity?: number }
		| { kind: 'ellipse'; cx: number; cy: number; rx: number; ry: number; transform: string };

	// Bespoke stroke-consistent celestial emblems (DESIGN-BRIEF §4).
	const EMBLEM_ART: Record<EmblemId, readonly Shape[]> = {
		earth: [
			{ kind: 'circle', cx: 12, cy: 12, r: 5.5 },
			{ kind: 'ellipse', cx: 12, cy: 12, rx: 10, ry: 4, transform: 'rotate(-18 12 12)' },
		],
		wormhole: [
			{ kind: 'circle', cx: 8, cy: 12, r: 3.6 },
			{ kind: 'circle', cx: 16, cy: 12, r: 3.6 },
			{ kind: 'path', d: 'M10.6 9.2 C12 10.6, 12 13.4, 13.4 14.8' },
			{ kind: 'path', d: 'M8 8.4 A3.6 3.6 0 0 1 11.6 12' },
			{ kind: 'path', d: 'M16 15.6 A3.6 3.6 0 0 1 12.4 12' },
		],
		blackhole: [
			{ kind: 'circle', cx: 12, cy: 12, r: 3.4 },
			{ kind: 'ellipse', cx: 12, cy: 12, rx: 9.5, ry: 3.4, transform: 'rotate(-16 12 12)' },
			{ kind: 'path', d: 'M12 4.2 A7.8 7.8 0 0 1 19.8 12' },
		],
		galaxy: [
			{ kind: 'path', d: 'M12 4.5 C16.4 4.5 19.5 7.8 19.5 12 C19.5 16.2 16.4 19.5 12 19.5' },
			{ kind: 'path', d: 'M12 8 C9.8 8 8 9.8 8 12 C8 14.2 9.8 16 12 16' },
			{ kind: 'circle', cx: 12, cy: 12, r: 1.3 },
		],
		anomaly: [
			{ kind: 'path', d: 'M12 5 L19.5 18.5 L4.5 18.5 Z' },
			{ kind: 'path', d: 'M12 5 L12 2' },
			{ kind: 'path', d: 'M6.5 7.5 L4.3 5.3' },
			{ kind: 'path', d: 'M17.5 7.5 L19.7 5.3' },
		],
		subspace: [
			{ kind: 'path', d: 'M5 13 A7 7 0 0 0 19 13' },
			{ kind: 'path', d: 'M12 13 V20' },
			{ kind: 'path', d: 'M5 13 H19' },
			{ kind: 'path', d: 'M12 13 L16.5 7.5' },
			{ kind: 'path', d: 'M17.5 4.5 A4.6 4.6 0 0 1 20.4 7.4' },
		],
		'rocky-orb': [
			{ kind: 'circle', cx: 12, cy: 12, r: 7 },
			{ kind: 'circle', cx: 9.4, cy: 9.8, r: 1.4 },
			{ kind: 'circle', cx: 14.6, cy: 13.6, r: 1.8 },
			{ kind: 'circle', cx: 10.8, cy: 15.4, r: 1 },
		],
		'red-orb': [
			{ kind: 'circle', cx: 12, cy: 12, r: 7 },
			{ kind: 'path', d: 'M8.2 6.6 C9.8 5.4, 14.2 5.4, 15.8 6.6' },
			{ kind: 'path', d: 'M5.2 13.5 H18.8' },
		],
		'belt-orb': [
			{ kind: 'circle', cx: 12, cy: 12, r: 5.4 },
			{ kind: 'ellipse', cx: 12, cy: 12, rx: 9.4, ry: 3.2, transform: 'rotate(-14 12 12)' },
			{ kind: 'circle', cx: 19.2, cy: 8.6, r: 1 },
		],
		'gas-giant': [
			{ kind: 'circle', cx: 12, cy: 12, r: 7 },
			{ kind: 'path', d: 'M6 9.4 H18' },
			{ kind: 'path', d: 'M5.1 12.4 H18.9' },
			{ kind: 'path', d: 'M6.4 15.4 H17.6' },
		],
		'ringed-orb': [
			{ kind: 'circle', cx: 12, cy: 12, r: 5 },
			{ kind: 'ellipse', cx: 12, cy: 12, rx: 9.6, ry: 3.1, transform: 'rotate(-18 12 12)' },
		],
		'ice-orb': [
			{ kind: 'circle', cx: 12, cy: 12, r: 7 },
			{ kind: 'path', d: 'M12 5 L9.2 12 L13.4 19' },
			{ kind: 'path', d: 'M6.4 9 L17.6 13.4' },
		],
		'kuiper-orb': [
			{ kind: 'circle', cx: 12, cy: 11, r: 4.4 },
			{ kind: 'path', d: 'M3.4 17.4 A12.5 12.5 0 0 1 20.6 17.4' },
			{ kind: 'circle', cx: 5.2, cy: 7.4, r: 0.9 },
			{ kind: 'circle', cx: 18.8, cy: 6.4, r: 0.9 },
		],
		gateway: [
			{ kind: 'circle', cx: 12, cy: 12, r: 7.2 },
			{ kind: 'circle', cx: 12, cy: 12, r: 3.4 },
			{ kind: 'path', d: 'M12 4.8 V8.6' },
			{ kind: 'path', d: 'M12 15.4 V19.2' },
			{ kind: 'path', d: 'M4.8 12 H8.6' },
			{ kind: 'path', d: 'M15.4 12 H19.2' },
		],
		crescent: [
			{ kind: 'path', d: 'M14.6 3.4 A9.6 9.6 0 1 0 14.6 20.6 A7.6 7.6 0 1 1 14.6 3.4 Z' },
			{ kind: 'circle', cx: 10.2, cy: 9.4, r: 1 },
			{ kind: 'circle', cx: 12.6, cy: 14.2, r: 1.3 },
		],
	};

	let { emblem, class: className = '' }: { emblem: EmblemId; class?: string } = $props();
	const art = $derived(EMBLEM_ART[emblem]);
</script>

<svg
	viewBox="0 0 24 24"
	fill="currentColor"
	stroke="currentColor"
	stroke-width="1.5"
	stroke-linecap="round"
	stroke-linejoin="round"
	aria-hidden="true"
	class={className}
>
	{#each art as shape (shape)}
		{#if shape.kind === 'path'}
			<path d={shape.d} fill-opacity={shape.fillOpacity ?? 0} />
		{:else if shape.kind === 'circle'}
			<circle cx={shape.cx} cy={shape.cy} r={shape.r} fill-opacity={shape.fillOpacity ?? 0} />
		{:else}
			<ellipse
				cx={shape.cx}
				cy={shape.cy}
				rx={shape.rx}
				ry={shape.ry}
				transform={shape.transform}
				fill-opacity="0"
			/>
		{/if}
	{/each}
</svg>