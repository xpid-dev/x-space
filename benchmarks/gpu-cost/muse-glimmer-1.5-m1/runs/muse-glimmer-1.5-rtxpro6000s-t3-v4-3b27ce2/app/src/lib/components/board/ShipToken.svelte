<script lang="ts">
	import type { Hull } from "$lib/engine/types";

	let {
		hull,
		color,
		name,
		active = false,
	}: { hull: Hull; color: string; name: string; active?: boolean } = $props();
</script>

<div
	class="ship-token"
	style="--livery: {color}"
	class:active
	role="img"
	aria-label="{name} ship"
	data-hull={hull}
>
	<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false">
		{#if hull === "vanguard"}
			<!-- Delta-wing interceptor -->
			<path d="M24 5 L36 40 L24 33 L12 40 Z" fill="var(--livery)" stroke="#e9eefb" stroke-width="1.4" />
			<path d="M24 12 L29 32 L24 29 L19 32 Z" fill="#e9eefb" opacity="0.85" />
		{:else if hull === "cassini"}
			<!-- Dish-array probe -->
			<ellipse cx="24" cy="15" rx="13" ry="6" fill="none" stroke="var(--livery)" stroke-width="2.6" />
			<path d="M24 21 L24 36 M24 36 L16 44 M24 36 L32 44" stroke="var(--livery)" stroke-width="2.4" stroke-linecap="round" />
			<circle cx="24" cy="36" r="3.4" fill="var(--livery)" stroke="#e9eefb" stroke-width="1.2" />
		{:else if hull === "helios"}
			<!-- Twin-nacelle solar clipper -->
			<path d="M24 6 L31 38 L24 34 L17 38 Z" fill="var(--livery)" stroke="#e9eefb" stroke-width="1.4" />
			<rect x="9" y="18" width="7" height="16" rx="2" fill="var(--livery)" stroke="#e9eefb" stroke-width="1.2" />
			<rect x="32" y="18" width="7" height="16" rx="2" fill="var(--livery)" stroke="#e9eefb" stroke-width="1.2" />
			<circle cx="12.5" cy="26" r="2.2" fill="#ffb84d" />
			<circle cx="35.5" cy="26" r="2.2" fill="#ffb84d" />
		{:else}
			<!-- Armoured hexagonal cruiser -->
			<polygon points="24,4 40,13 40,31 24,44 8,31 8,13" fill="var(--livery)" stroke="#e9eefb" stroke-width="1.6" />
			<polygon points="24,13 33,18 33,28 24,36 15,28 15,18" fill="none" stroke="#e9eefb" stroke-width="1.4" opacity="0.9" />
			<circle cx="24" cy="24" r="3" fill="#e9eefb" />
		{/if}
	</svg>
</div>

<style>
	.ship-token {
		display: grid;
		place-items: center;
		width: 100%;
		height: 100%;
		padding: 2px;
	}
	.ship-token svg {
		width: 100%;
		height: 100%;
		max-width: 34px;
		max-height: 34px;
		filter: drop-shadow(0 3px 4px rgba(0, 0, 0, 0.7));
	}
	.ship-token.active svg {
		animation: token-pulse 1.1s ease-in-out infinite;
	}
	@keyframes token-pulse {
		0%,
		100% {
			filter: drop-shadow(0 0 2px var(--livery)) drop-shadow(0 3px 4px rgba(0, 0, 0, 0.7));
		}
		50% {
			filter: drop-shadow(0 0 9px var(--livery)) drop-shadow(0 3px 4px rgba(0, 0, 0, 0.7));
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.ship-token.active svg {
			animation: none;
		}
	}
</style>
