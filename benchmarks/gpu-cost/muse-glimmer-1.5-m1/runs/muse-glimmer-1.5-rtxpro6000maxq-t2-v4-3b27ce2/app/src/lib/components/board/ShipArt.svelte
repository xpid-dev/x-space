<script lang="ts">
	import type { HullId } from "$lib/engine/types";

	let { hull, color, size = 44 }: { hull: HullId; color: string; size?: number } = $props();
</script>

<svg
	viewBox="0 0 48 48"
	width={size}
	height={size}
	aria-hidden="true"
	style="--hull: {color}"
	class="ship-art"
>
	{#if hull === "vanguard"}
		<!-- Delta-wing interceptor -->
		<path d="M24 3 L39 41 L24 33 L9 41 Z" fill="color-mix(in srgb, var(--hull) 28%, transparent)" stroke="var(--hull)" stroke-width="2" stroke-linejoin="round" />
		<circle cx="24" cy="22" r="4" fill="var(--hull)" />
		<path d="M16 38 L24 33 L32 38" fill="none" stroke="var(--hull)" stroke-width="1.5" />
	{:else if hull === "cassini"}
		<!-- Dish-array deep-space probe -->
		<path d="M10 14 Q24 34 38 14 Q24 22 10 14 Z" fill="color-mix(in srgb, var(--hull) 28%, transparent)" stroke="var(--hull)" stroke-width="2" stroke-linejoin="round" />
		<path d="M24 18 L24 34" stroke="var(--hull)" stroke-width="2" />
		<circle cx="24" cy="38" r="5" fill="none" stroke="var(--hull)" stroke-width="2" />
		<circle cx="24" cy="38" r="1.8" fill="var(--hull)" />
		<path d="M8 8 L12 12 M40 8 L36 12" stroke="var(--hull)" stroke-width="1.5" />
	{:else if hull === "helios"}
		<!-- Twin-nacelle solar clipper -->
		<path d="M24 5 L31 26 L24 31 L17 26 Z" fill="color-mix(in srgb, var(--hull) 28%, transparent)" stroke="var(--hull)" stroke-width="2" stroke-linejoin="round" />
		<rect x="7" y="22" width="8" height="12" rx="2" fill="none" stroke="var(--hull)" stroke-width="2" />
		<rect x="33" y="22" width="8" height="12" rx="2" fill="none" stroke="var(--hull)" stroke-width="2" />
		<path d="M15 28 L17 26 M33 26 L35 28" stroke="var(--hull)" stroke-width="1.5" />
		<circle cx="24" cy="18" r="3" fill="var(--hull)" />
	{:else}
		<!-- Armored hexagonal cruiser -->
		<polygon points="24,4 40,13 40,31 24,41 8,31 8,13" fill="color-mix(in srgb, var(--hull) 28%, transparent)" stroke="var(--hull)" stroke-width="2" stroke-linejoin="round" />
		<polygon points="24,13 33,18.5 33,27.5 24,33 15,27.5 15,18.5" fill="none" stroke="var(--hull)" stroke-width="1.5" stroke-linejoin="round" />
		<circle cx="24" cy="23" r="3.5" fill="var(--hull)" />
	{/if}
</svg>

<style>
	.ship-art {
		filter: drop-shadow(0 2px 4px rgb(0 0 0 / 0.6));
	}
</style>
