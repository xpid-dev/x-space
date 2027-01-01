<script lang="ts">
	import type { HullId } from "$lib/engine/types";

	let { hull, color }: { hull: HullId; color: string } = $props();
</script>

<svg viewBox="0 0 48 48" aria-hidden="true" class="h-full w-full" fill="none">
	{#if hull === "vanguard"}
		<!-- Delta-wing interceptor -->
		<path
			d="M24 3 L39 41 L27 35 L21 35 L9 41 Z"
			stroke={color}
			stroke-width="2.4"
			stroke-linejoin="round"
			fill="{color}22"
		/>
		<circle cx="24" cy="20" r="4" stroke={color} stroke-width="2" fill={color} />
		<path d="M24 26 L24 34" stroke={color} stroke-width="2" />
	{:else if hull === "cassini"}
		<!-- Dish-array probe -->
		<ellipse cx="24" cy="12" rx="11" ry="5" stroke={color} stroke-width="2.4" fill="{color}22" />
		<path d="M24 17 L24 30 M24 30 L15 41 M24 30 L33 41 M17 41 L31 41" stroke={color} stroke-width="2.4" stroke-linecap="round" />
		<circle cx="24" cy="12" r="2.4" fill={color} />
		<rect x="20" y="30" width="8" height="6" rx="1.5" stroke={color} stroke-width="2" fill="{color}22" />
	{:else if hull === "helios"}
		<!-- Twin-nacelle solar clipper -->
		<path d="M24 4 L30 34 L24 40 L18 34 Z" stroke={color} stroke-width="2.4" stroke-linejoin="round" fill="{color}22" />
		<rect x="7" y="18" width="7" height="14" rx="2" stroke={color} stroke-width="2.2" fill="{color}22" />
		<rect x="34" y="18" width="7" height="14" rx="2" stroke={color} stroke-width="2.2" fill="{color}22" />
		<path d="M14 25 L18 25 M30 25 L34 25" stroke={color} stroke-width="2" />
		<circle cx="24" cy="16" r="3.4" fill={color} />
	{:else}
		<!-- Armored hexagonal cruiser -->
		<path
			d="M24 3 L40 12 L40 30 L24 42 L8 30 L8 12 Z"
			stroke={color}
			stroke-width="2.4"
			stroke-linejoin="round"
			fill="{color}22"
		/>
		<path d="M24 12 L33 18 L33 28 L24 35 L15 28 L15 18 Z" stroke={color} stroke-width="2" />
		<circle cx="24" cy="23" r="3" fill={color} />
	{/if}
</svg>
