<script lang="ts">
	import type { HullId } from '$lib/engine/types';

	let {
		hull,
		livery,
		playerId,
		space,
		active = false,
		hopping = false,
		trapped = false,
	}: {
		hull: HullId;
		livery: string;
		playerId: number;
		space: number;
		active?: boolean;
		hopping?: boolean;
		trapped?: boolean;
	} = $props();
</script>

<span
	data-token={playerId}
	data-space={space}
	class="ship-token {active ? 'ship-token--active' : ''} {hopping ? 'ship-token--hop' : ''} {trapped
		? 'ship-token--trapped'
		: ''}"
	style="--livery: {livery}"
	aria-label="Ship {playerId + 1} at space {space}"
	role="img"
>
	<svg viewBox="0 0 32 32" class="h-full w-full" aria-hidden="true">
		{#if hull === 'vanguard'}
			<!-- Delta-wing interceptor -->
			<path
				d="M16 2 L26 27 L19 23 L16 26 L13 23 L6 27 Z"
				fill="var(--livery)"
				stroke="#060a13"
				stroke-width="1.5"
				stroke-linejoin="round"
			/>
			<path d="M16 6 L20 22 L16 20 L12 22 Z" fill="#e9eefb" opacity="0.85" />
			<circle cx="16" cy="12" r="2.2" fill="#060a13" />
		{:else if hull === 'cassini'}
			<!-- Dish-array deep-space probe -->
			<path d="M5 9 Q16 20 27 9 Q16 15 5 9 Z" fill="var(--livery)" stroke="#060a13" stroke-width="1.5" />
			<line x1="16" y1="13" x2="16" y2="24" stroke="var(--livery)" stroke-width="2" />
			<circle cx="16" cy="26.5" r="3" fill="#e9eefb" stroke="#060a13" stroke-width="1.5" />
			<circle cx="16" cy="26.5" r="1.2" fill="var(--livery)" />
		{:else if hull === 'helios'}
			<!-- Twin-nacelle solar clipper -->
			<path d="M16 3 L20 18 L16 30 L12 18 Z" fill="var(--livery)" stroke="#060a13" stroke-width="1.5" stroke-linejoin="round" />
			<rect x="6" y="12" width="4" height="9" rx="1.5" fill="var(--livery)" stroke="#060a13" />
			<rect x="22" y="12" width="4" height="9" rx="1.5" fill="var(--livery)" stroke="#060a13" />
			<circle cx="8" cy="16.5" r="1.3" fill="#fff7d6" />
			<circle cx="24" cy="16.5" r="1.3" fill="#fff7d6" />
		{:else}
			<!-- Armored hexagonal cruiser -->
			<polygon
				points="16,2 29,9.5 29,22.5 16,30 3,22.5 3,9.5"
				fill="var(--livery)"
				stroke="#060a13"
				stroke-width="1.5"
				stroke-linejoin="round"
			/>
			<polygon points="16,8 23,12 23,20 16,24 9,20 9,12" fill="#060a13" opacity="0.35" />
			<circle cx="16" cy="16" r="3" fill="#e9eefb" stroke="#060a13" stroke-width="1.5" />
		{/if}
	</svg>
</span>

<style>
	.ship-token {
		display: block;
		width: 100%;
		height: 100%;
		filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.7));
	}
	.ship-token--active {
		filter: drop-shadow(0 0 5px var(--livery)) drop-shadow(0 2px 3px rgba(0, 0, 0, 0.7));
	}
	.ship-token--hop {
		animation: ship-hop 160ms ease-out;
	}
	.ship-token--trapped {
		animation: ship-orbit 2.4s linear infinite;
		opacity: 0.9;
	}
	@keyframes ship-hop {
		0% {
			transform: translateY(0) scale(1);
		}
		40% {
			transform: translateY(-45%) scale(1.12) rotate(-4deg);
		}
		100% {
			transform: translateY(0) scale(1);
		}
	}
	@keyframes ship-orbit {
		from {
			transform: rotate(0deg) translateY(-1px) rotate(0deg);
		}
		to {
			transform: rotate(360deg) translateY(-1px) rotate(-360deg);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.ship-token--hop,
		.ship-token--trapped {
			animation: none;
		}
	}
</style>
