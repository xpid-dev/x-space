<script lang="ts">
	import type { HullClass } from "$lib/engine/types";

	let {
		hull,
		livery,
		size = 24,
	}: {
		hull: HullClass;
		livery: string;
		size?: number;
	} = $props();
</script>

<!-- Bespoke fleet hull silhouettes — four distinct classes, stroke-consistent
     line art tinted with the commander's livery (DESIGN-BRIEF §4, no emoji). -->
<svg
	width={size}
	height={size}
	viewBox="0 0 32 32"
	fill="none"
	aria-hidden="true"
	focusable="false"
>
	{#if hull === "vanguard"}
		<!-- Vanguard: delta-wing interceptor -->
		<path
			d="M16 2.5 29 28.5 16 22 3 28.5Z"
			fill={livery}
			fill-opacity="0.16"
			stroke={livery}
			stroke-width="1.8"
			stroke-linejoin="round"
		/>
		<path d="M16 8.5v9M10.5 20.5 16 17.8l5.5 2.7" stroke={livery} stroke-width="1.4" stroke-linecap="round" opacity="0.85" />
		<circle cx="16" cy="26.4" r="1.5" fill={livery} opacity="0.9" />
	{:else if hull === "cassini"}
		<!-- Cassini: dish-array deep-space probe -->
		<path
			d="M7.5 13.5a8.5 8.5 0 0 1 17 0c0 1.2-1 2-2.6 2.4L18 21h-4l-3.9-5.1C8.5 15.5 7.5 14.7 7.5 13.5Z"
			fill={livery}
			fill-opacity="0.16"
			stroke={livery}
			stroke-width="1.8"
			stroke-linejoin="round"
		/>
		<path d="M16 15.9V25M11 25h10" stroke={livery} stroke-width="1.6" stroke-linecap="round" />
		<circle cx="16" cy="11.5" r="1.8" fill={livery} opacity="0.9" />
		<path d="M20.5 6.5a6 6 0 0 1 3 3M11.5 6.5a6 6 0 0 0-3 3" stroke={livery} stroke-width="1.3" stroke-linecap="round" opacity="0.7" />
	{:else if hull === "helios"}
		<!-- Helios: twin-nacelle solar clipper -->
		<rect x="4" y="8" width="6" height="16" rx="2.4" fill={livery} fill-opacity="0.16" stroke={livery} stroke-width="1.8" />
		<rect x="22" y="8" width="6" height="16" rx="2.4" fill={livery} fill-opacity="0.16" stroke={livery} stroke-width="1.8" />
		<path d="M16 3.5 20 12v12l-4 5-4-5V12Z" fill={livery} fill-opacity="0.22" stroke={livery} stroke-width="1.8" stroke-linejoin="round" />
		<path d="M10 12h12M10 20h12" stroke={livery} stroke-width="1.3" opacity="0.7" />
		<circle cx="16" cy="26.6" r="1.4" fill={livery} opacity="0.9" />
	{:else}
		<!-- Aegis: armored hexagonal cruiser -->
		<path
			d="M16 2.8 27.4 9.4v13.2L16 29.2 4.6 22.6V9.4Z"
			fill={livery}
			fill-opacity="0.16"
			stroke={livery}
			stroke-width="1.8"
			stroke-linejoin="round"
		/>
		<path d="M16 9.2 22 12.6v6.8L16 22.8 10 19.4v-6.8Z" stroke={livery} stroke-width="1.4" stroke-linejoin="round" opacity="0.85" />
		<circle cx="16" cy="16" r="1.8" fill={livery} opacity="0.9" />
		<path d="M16 2.8v6.4M27.4 22.6 22 19.4M4.6 22.6 10 19.4" stroke={livery} stroke-width="1.2" opacity="0.6" />
	{/if}
</svg>