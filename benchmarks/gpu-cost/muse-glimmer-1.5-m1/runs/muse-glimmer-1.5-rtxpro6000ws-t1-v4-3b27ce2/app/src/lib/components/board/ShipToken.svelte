<script lang="ts">
	import type { HullId } from "$lib/engine/types";

	let {
		hull,
		color,
		active = false,
		trapped = false,
		size = 30,
	}: {
		hull: HullId;
		color: string;
		active?: boolean;
		trapped?: boolean;
		size?: number;
	} = $props();
</script>

<div
	class="ship-token"
	class:active
	class:trapped
	style="--hull-color: {color}; max-width: {size}px; max-height: {size}px;"
	aria-hidden="true"
>
	<svg viewBox="0 0 32 32" width="100%" height="100%" focusable="false">
		{#if hull === "vanguard"}
			<!-- Delta-wing interceptor -->
			<path d="M16 3 L26 27 L19 23 L16 25 L13 23 L6 27 Z" fill={color} stroke="#060a13" stroke-width="1.5" />
			<path d="M16 7 L19.5 20 L16 22 L12.5 20 Z" fill="#e9eefb" opacity="0.85" />
			<circle cx="16" cy="17" r="2" fill="#060a13" />
		{:else if hull === "cassini"}
			<!-- Dish-array probe -->
			<path d="M16 14 L16 27 M16 27 L11 30 M16 27 L21 30" stroke={color} stroke-width="2.5" stroke-linecap="round" />
			<path d="M5 5 A12 12 0 0 1 27 5 L16 13 Z" fill={color} stroke="#060a13" stroke-width="1.5" />
			<path d="M16 13 L16 20" stroke="#e9eefb" stroke-width="2" />
			<circle cx="16" cy="22" r="3" fill="#e9eefb" stroke="#060a13" />
		{:else if hull === "helios"}
			<!-- Twin-nacelle solar clipper -->
			<rect x="5" y="8" width="5" height="16" rx="2" fill={color} stroke="#060a13" />
			<rect x="22" y="8" width="5" height="16" rx="2" fill={color} stroke="#060a13" />
			<path d="M16 4 L21 14 L16 18 L11 14 Z" fill={color} stroke="#060a13" stroke-width="1.5" />
			<path d="M9 12 L13 16 M23 12 L19 16" stroke="#e9eefb" stroke-width="1.5" />
			<circle cx="16" cy="11" r="1.8" fill="#060a13" />
		{:else}
			<!-- Armored hexagonal cruiser -->
			<path d="M16 3 L27 10 L27 22 L16 29 L5 22 L5 10 Z" fill={color} stroke="#060a13" stroke-width="1.5" />
			<path d="M16 8 L22 12 L22 20 L16 24 L10 20 L10 12 Z" fill="#060a13" opacity="0.55" />
			<circle cx="16" cy="16" r="3" fill="#e9eefb" />
			<path d="M16 3 L16 8 M27 10 L22 12 M27 22 L22 20 M16 29 L16 24 M5 22 L10 20 M5 10 L10 12" stroke="#060a13" stroke-width="1.2" />
		{/if}
	</svg>
</div>

<style>
	.ship-token {
		display: grid;
		place-items: center;
		width: 100%;
		height: 100%;
		filter: drop-shadow(0 3px 4px rgba(0, 0, 0, 0.65));
		animation: hop-in 180ms ease-out;
	}
	.ship-token.active {
		filter: drop-shadow(0 0 6px var(--hull-color)) drop-shadow(0 3px 4px rgba(0, 0, 0, 0.65));
	}
	.ship-token.trapped {
		animation: trapped-hover 1.6s ease-in-out infinite;
	}
	@keyframes hop-in {
		0% {
			transform: translateY(-12px) scale(1.18);
			filter: drop-shadow(0 10px 8px rgba(0, 0, 0, 0.5));
		}
		100% {
			transform: translateY(0) scale(1);
		}
	}
	@keyframes trapped-hover {
		0%,
		100% {
			transform: translateY(0) rotate(-6deg);
		}
		50% {
			transform: translateY(-4px) rotate(6deg);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.ship-token,
		.ship-token.trapped {
			animation: none;
		}
	}
</style>
