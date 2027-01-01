<script lang="ts">
	import type { HullClass } from "$lib/engine/types";

	interface Props {
		hull: HullClass;
		livery: string;
		label: string;
		active?: boolean;
		size?: number;
	}

	let { hull, livery, label, active = false, size = 28 }: Props = $props();
</script>

<span
	class="ship-token inline-flex shrink-0 items-center justify-center {active ? 'ship-token--active' : ''}"
	style="width:{size}px;height:{size}px"
	title={label}
	aria-label={label}
	role="img"
>
	<svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true">
		{#if hull === "vanguard"}
			<!-- Delta-wing interceptor -->
			<polygon points="24,4 38,40 24,32 10,40" fill={livery} stroke="#060a13" stroke-width="2" />
			<polygon points="24,10 31,34 24,29 17,34" fill="#e9eefb" opacity="0.85" />
		{:else if hull === "cassini"}
			<!-- Dish-array deep-space probe -->
			<ellipse cx="24" cy="15" rx="15" ry="7" fill={livery} stroke="#060a13" stroke-width="2" />
			<line x1="24" y1="15" x2="24" y2="38" stroke={livery} stroke-width="3" />
			<rect x="18" y="36" width="12" height="7" rx="2" fill={livery} stroke="#060a13" stroke-width="2" />
			<circle cx="24" cy="15" r="3" fill="#060a13" />
		{:else if hull === "helios"}
			<!-- Twin-nacelle solar clipper -->
			<polygon points="24,5 29,34 24,40 19,34" fill={livery} stroke="#060a13" stroke-width="2" />
			<rect x="7" y="20" width="11" height="9" rx="2" fill={livery} stroke="#060a13" stroke-width="2" />
			<rect x="30" y="20" width="11" height="9" rx="2" fill={livery} stroke="#060a13" stroke-width="2" />
			<line x1="18" y1="24" x2="30" y2="24" stroke="#060a13" stroke-width="2" />
		{:else}
			<!-- Armored hexagonal cruiser -->
			<polygon
				points="24,4 41,14 41,34 24,44 7,34 7,14"
				fill={livery}
				stroke="#060a13"
				stroke-width="2"
			/>
			<polygon points="24,12 34,18 34,30 24,36 14,30 14,18" fill="#060a13" opacity="0.45" />
			<circle cx="24" cy="24" r="4" fill="#e9eefb" />
		{/if}
	</svg>
</span>

<style>
	.ship-token {
		filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.65));
	}
	.ship-token--active {
		filter: drop-shadow(0 0 6px var(--signal-ion)) drop-shadow(0 2px 3px rgba(0, 0, 0, 0.65));
	}
</style>
