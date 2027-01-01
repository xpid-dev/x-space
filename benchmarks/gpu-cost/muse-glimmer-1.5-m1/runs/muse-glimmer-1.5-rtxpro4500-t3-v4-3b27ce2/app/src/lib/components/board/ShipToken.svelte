<script lang="ts">
	import { hullFor } from "./ship-data";

	interface Props {
		playerIndex: number;
		/** Settled tokens carry data-space; the travelling ghost does not. */
		space?: number;
		active?: boolean;
		ghost?: boolean;
		board?: boolean;
	}

	let { playerIndex, space, active = false, ghost = false, board = false }: Props = $props();
	const hull = $derived(hullFor(playerIndex));
	const color = $derived(hull.livery);
</script>

<span
	class="ship-token"
	class:active
	class:ghost
	data-testid={ghost ? "ship-ghost" : "ship-token"}
	data-player={playerIndex}
	data-hull={hull.id}
	data-space={space ?? -1}
	data-board-token={board ? "true" : undefined}
	title={`${hull.name} — ${hull.callsign}`}
	aria-label={`${hull.name} ship, player ${playerIndex + 1}`}
	role="img"
>
	<svg viewBox="0 0 32 32" aria-hidden="true">
		{#if hull.id === "vanguard"}
			<!-- Delta-wing interceptor -->
			<path d="M16 3 L23 26 L16 22 L9 26 Z" fill={color} stroke="#060a13" stroke-width="1.5" />
			<path d="M16 3 L19 20 L16 18 L13 20 Z" fill="#e9eefb" opacity="0.85" />
			<circle cx="16" cy="12" r="2.2" fill="#060a13" />
		{:else if hull.id === "cassini"}
			<!-- Dish-array deep-space probe -->
			<circle cx="16" cy="12" r="7" fill="none" stroke={color} stroke-width="2.5" />
			<path d="M16 5 L16 12 L22 12 M16 12 L10 12" stroke={color} stroke-width="1.5" />
			<rect x="13.5" y="18" width="5" height="9" rx="1.5" fill={color} stroke="#060a13" />
			<path d="M13.5 22 L8 28 M18.5 22 L24 28" stroke={color} stroke-width="1.8" stroke-linecap="round" />
		{:else if hull.id === "helios"}
			<!-- Twin-nacelle solar clipper -->
			<path d="M16 4 L19 16 L16 28 L13 16 Z" fill={color} stroke="#060a13" stroke-width="1.5" />
			<rect x="5" y="11" width="7" height="4" rx="1" fill={color} stroke="#060a13" />
			<rect x="20" y="11" width="7" height="4" rx="1" fill={color} stroke="#060a13" />
			<circle cx="16" cy="16" r="2.6" fill="#060a13" />
			<path d="M12 11 L8 6 M20 11 L24 6" stroke="#ffb84d" stroke-width="1.4" />
		{:else}
			<!-- Armored hexagonal cruiser -->
			<path
				d="M16 3 L27 9.5 L27 22.5 L16 29 L5 22.5 L5 9.5 Z"
				fill={color}
				stroke="#060a13"
				stroke-width="1.5"
			/>
			<path d="M16 8 L22 11.5 L22 20.5 L16 24 L10 20.5 L10 11.5 Z" fill="#060a13" opacity="0.35" />
			<circle cx="16" cy="16" r="2.6" fill="#e9eefb" />
		{/if}
	</svg>
</span>

<style>
	.ship-token {
		display: inline-flex;
		width: 100%;
		height: 100%;
		align-items: center;
		justify-content: center;
		padding: 1px;
		border-radius: 999px;
	}
	.ship-token svg {
		width: 92%;
		height: 92%;
		filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.7));
	}
	.ship-token.active {
		outline: 2px solid #4be1ff;
		outline-offset: 1px;
		box-shadow: 0 0 8px rgba(75, 225, 255, 0.65);
	}
	.ship-token.ghost {
		animation: ship-hop 190ms ease-in-out;
	}
	@media (prefers-reduced-motion: reduce) {
		.ship-token.ghost {
			animation: none;
		}
	}
	@keyframes ship-hop {
		0% {
			transform: translateY(0) scale(1);
		}
		45% {
			transform: translateY(-9px) scale(1.12) rotate(-4deg);
			filter: drop-shadow(0 8px 5px rgba(0, 0, 0, 0.55));
		}
		100% {
			transform: translateY(0) scale(1);
		}
	}
</style>
