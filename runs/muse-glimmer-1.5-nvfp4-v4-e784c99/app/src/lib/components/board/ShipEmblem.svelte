<script lang="ts">
	import type { HullId } from "$lib/engine/types";

	let { hull, color = "currentColor", size = 32 }: { hull: HullId; color?: string; size?: number } =
		$props();
</script>

<svg
	width={size}
	height={size}
	viewBox="0 0 32 32"
	fill="none"
	aria-hidden="true"
	style="color: {color}"
>
	{#if hull === "vanguard"}
		<!-- Delta-wing interceptor -->
		<path d="M16 3 L23 25 L16 20 L9 25 Z" fill="currentColor" stroke="var(--foreground)" stroke-width="1" />
		<path d="M16 8 L19 20 L16 17.5 L13 20 Z" fill="var(--background)" opacity="0.55" />
	{:else if hull === "cassini"}
		<!-- Dish-array probe -->
		<ellipse cx="16" cy="9" rx="9" ry="4.5" fill="currentColor" stroke="var(--foreground)" stroke-width="1" />
		<path d="M16 13.5 L16 24 M16 24 L11 29 M16 24 L21 29" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
		<circle cx="16" cy="24" r="2.2" fill="var(--background)" stroke="currentColor" stroke-width="1.5" />
	{:else if hull === "helios"}
		<!-- Twin-nacelle solar clipper -->
		<path d="M16 4 L19 16 L16 28 L13 16 Z" fill="currentColor" stroke="var(--foreground)" stroke-width="1" />
		<rect x="4" y="13" width="7" height="6" rx="1.5" fill="currentColor" stroke="var(--foreground)" />
		<rect x="21" y="13" width="7" height="6" rx="1.5" fill="currentColor" stroke="var(--foreground)" />
		<circle cx="16" cy="16" r="2.4" fill="var(--background)" stroke="var(--foreground)" stroke-width="1" />
	{:else}
		<!-- Armored hexagonal cruiser -->
		<path
			d="M16 3 L27 9.5 L27 22.5 L16 29 L5 22.5 L5 9.5 Z"
			fill="currentColor"
			stroke="var(--foreground)"
			stroke-width="1"
		/>
		<path d="M16 9 L22 12.5 L22 19.5 L16 23 L10 19.5 L10 12.5 Z" fill="var(--background)" opacity="0.55" />
		<circle cx="16" cy="16" r="2" fill="currentColor" />
	{/if}
</svg>
