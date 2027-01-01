<script lang="ts">
	import type { HullId } from '$lib/engine/types.js';

	let {
		hull,
		color,
		label,
		active = false,
		hopping = false,
	}: {
		hull: HullId;
		color: string;
		label: string;
		active?: boolean;
		hopping?: boolean;
	} = $props();
</script>

<span
	class="ship-token {active ? 'ship-active' : ''} {hopping ? 'ship-hopping' : ''}"
	style="--livery:{color}"
	role="img"
	aria-label="{label} ship"
	title={label}
>
	<svg viewBox="0 0 48 48" aria-hidden="true">
		{#if hull === 'vanguard'}
			<!-- delta-wing interceptor -->
			<path d="M24 4 L38 40 L24 33 L10 40 Z" fill={color} stroke="#060a13" stroke-width="2" stroke-linejoin="round" />
			<path d="M24 4 L29 26 L19 26 Z" fill="#e9eefb" opacity="0.55" />
		{:else if hull === 'cassini'}
			<!-- dish-array deep-space probe -->
			<circle cx="24" cy="24" r="9" fill="none" stroke={color} stroke-width="3" />
			<path d="M24 15 L24 6 M24 33 L24 42 M15 24 L6 24 M33 24 L42 24" stroke={color} stroke-width="2.5" />
			<circle cx="24" cy="24" r="3.5" fill={color} />
			<path d="M24 33 L24 40 L18 44 M24 40 L30 44" stroke={color} stroke-width="2.5" fill="none" />
		{:else if hull === 'helios'}
			<!-- twin-nacelle solar clipper -->
			<path d="M24 6 L31 22 L31 40 L24 34 L17 40 L17 22 Z" fill={color} stroke="#060a13" stroke-width="2" stroke-linejoin="round" />
			<path d="M8 20 L16 22 M8 30 L16 28 M40 20 L32 22 M40 30 L32 28" stroke="#ffb84d" stroke-width="3" />
			<circle cx="24" cy="20" r="3" fill="#e9eefb" />
		{:else}
			<!-- armored hexagonal cruiser -->
			<polygon points="24,4 40,14 40,32 24,44 8,32 8,14" fill={color} stroke="#060a13" stroke-width="2" stroke-linejoin="round" />
			<polygon points="24,12 33,18 33,29 24,36 15,29 15,18" fill="#060a13" opacity="0.35" />
			<circle cx="24" cy="24" r="3.5" fill="#e9eefb" />
		{/if}
	</svg>
</span>

<style>
	.ship-token {
		display: block;
		width: 100%;
		height: 100%;
		min-height: 0;
		box-sizing: border-box;
		filter: drop-shadow(0 3px 3px rgba(0, 0, 0, 0.65));
	}
	.ship-token svg {
		display: block;
		width: 100%;
		height: 100%;
	}
	.ship-active {
		outline: 2px solid var(--signal-ion);
		outline-offset: -1px;
		border-radius: 4px;
	}
	.ship-hopping {
		animation: hop-lift 160ms ease-in-out;
	}
	@keyframes hop-lift {
		0% {
			transform: translateY(0) scale(1);
		}
		40% {
			transform: translateY(-55%) scale(1.12);
		}
		100% {
			transform: translateY(0) scale(1);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.ship-hopping {
			animation: none;
		}
	}
</style>
