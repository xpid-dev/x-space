<script lang="ts">
	import type { ShipClass } from '$lib/engine/types';

	let {
		ship,
		color,
		size = 28,
		flying = false,
		active = false,
	}: {
		ship: ShipClass;
		color: string;
		size?: number;
		/** Boosts engine glow + thruster streak while the ship is in flight. */
		flying?: boolean;
		/** Active commander: subtle livery ring beneath the hull. */
		active?: boolean;
	} = $props();

	/** Slightly darker shade of the livery for hull strokes. */
	const strokeColor = $derived(`color-mix(in srgb, ${color} 55%, #060a13)`);
	const glowColor = $derived(`color-mix(in srgb, ${color} 70%, #ffffff)`);
</script>

<div
	class="ship-token"
	class:flying
	class:active
	style:width="{size}px"
	style:height="{size}px"
	style:--livery={color}
	style:--livery-stroke={strokeColor}
	style:--livery-glow={glowColor}
	role="img"
	aria-label="{ship} class ship"
	data-ship={ship}
>
	<svg viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
		{#if ship === 'vanguard'}
			<!-- Delta-wing interceptor -->
			<path class="hull" d="M16 2 L27.5 26.5 L16 21.5 L4.5 26.5 Z" />
			<path class="facet" d="M16 5.5 L21 17 L16 14.6 L11 17 Z" />
			<circle class="cockpit" cx="16" cy="11.5" r="1.7" />
			<path class="engine" d="M10.6 24.2 L13 23.2 L12.2 26.4 Z M21.4 24.2 L19 23.2 L19.8 26.4 Z" />
		{:else if ship === 'cassini'}
			<!-- Dish-array deep-space probe -->
			<ellipse class="hull" cx="16" cy="9.5" rx="8.6" ry="4.8" />
			<ellipse class="facet" cx="16" cy="9.5" rx="5.4" ry="2.8" />
			<path class="strut" d="M15.2 12.5 L16.8 12.5 L16.4 17 L15.6 17 Z" />
			<rect class="hull" x="12.6" y="17" width="6.8" height="8.6" rx="1.6" />
			<path class="facet" d="M12.6 19.4 L19.4 19.4 L19.4 21 L12.6 21 Z" />
			<path class="wing" d="M4.5 18.5 L11.4 20.2 L11.4 22 L4.5 20.3 Z M27.5 18.5 L20.6 20.2 L20.6 22 L27.5 20.3 Z" />
			<circle class="cockpit" cx="16" cy="9.5" r="1.3" />
		{:else if ship === 'helios'}
			<!-- Twin-nacelle solar clipper -->
			<path class="hull" d="M16 2.5 L20 9.5 L20 24 L16 29 L12 24 L12 9.5 Z" />
			<path class="facet" d="M16 5 L18.4 10 L18.4 15 L13.6 15 L13.6 10 Z" />
			<rect class="wing" x="4.6" y="9.5" width="4.6" height="13" rx="2.2" />
			<rect class="wing" x="22.8" y="9.5" width="4.6" height="13" rx="2.2" />
			<path class="strut" d="M9.2 13 L12 14.4 L12 16.6 L9.2 15.4 Z M22.8 13 L20 14.4 L20 16.6 L22.8 15.4 Z" />
			<path class="engine" d="M5.6 23.5 L8.2 23.5 L6.9 27.5 Z M23.8 23.5 L26.4 23.5 L25.1 27.5 Z" />
			<circle class="cockpit" cx="16" cy="8" r="1.5" />
	 {:else}
			<!-- Aegis armored hexagonal cruiser -->
			<path class="hull" d="M16 2.5 L27 9.5 L27 22.5 L16 29.5 L5 22.5 L5 9.5 Z" />
			<path class="facet" d="M16 6.5 L23.4 11.2 L23.4 20.8 L16 25.5 L8.6 20.8 L8.6 11.2 Z" />
			<path class="facet" d="M16 9.2 L20.6 12.1 L20.6 17.9 L16 20.8 L11.4 17.9 L11.4 12.1 Z" opacity="0.35" />
			<circle class="cockpit" cx="16" cy="11.6" r="1.8" />
			<path class="strut" d="M15.4 14.6 L16.6 14.6 L16.6 19.4 L15.4 19.4 Z" />
			<path class="engine" d="M11 24.6 L14 26 L12.4 28.4 Z M21 24.6 L18 26 L19.6 28.4 Z" />
		{/if}
	</svg>
	<span class="thruster" aria-hidden="true"></span>
</div>

<style>
	.ship-token {
		position: relative;
		display: grid;
		place-items: center;
		filter: drop-shadow(0 3px 4px rgb(0 0 0 / 0.65));
		transition: filter 200ms ease;
	}

	.ship-token svg {
		width: 100%;
		height: 100%;
		overflow: visible;
	}

	.hull {
		fill: var(--livery);
		stroke: var(--livery-stroke);
		stroke-width: 1.1;
		stroke-linejoin: round;
	}

	.facet {
		fill: color-mix(in srgb, var(--livery) 55%, #ffffff);
		opacity: 0.5;
		stroke: none;
	}

	.wing {
		fill: color-mix(in srgb, var(--livery) 70%, #0a101d);
		stroke: var(--livery-stroke);
		stroke-width: 0.9;
		stroke-linejoin: round;
	}

	.strut {
		fill: var(--livery-stroke);
		stroke: none;
	}

	.cockpit {
		fill: color-mix(in srgb, var(--livery-glow) 60%, #ffffff);
		stroke: var(--livery-stroke);
		stroke-width: 0.7;
	}

	/* Engine glow: subtle at rest, blazing in flight. */
	.engine {
		fill: var(--signal-ion, #4be1ff);
		opacity: 0.55;
	}

	.ship-token.flying .engine {
		opacity: 1;
		filter: drop-shadow(0 0 3px var(--livery-glow));
	}

	.thruster {
		position: absolute;
		left: 50%;
		bottom: -14%;
		width: 34%;
		height: 46%;
		transform: translateX(-50%) scaleY(0);
		transform-origin: top center;
		border-radius: 999px;
		background: linear-gradient(to bottom, var(--livery-glow), transparent 85%);
		opacity: 0;
		pointer-events: none;
	}

	.ship-token.flying .thruster {
		transform: translateX(-50%) scaleY(1);
		opacity: 0.9;
		animation: thruster-flicker 180ms ease-in-out infinite alternate;
	}

	.ship-token.active::after {
		content: '';
		position: absolute;
		inset: -18%;
		border-radius: 999px;
		border: 1px solid color-mix(in srgb, var(--livery) 65%, transparent);
		box-shadow: 0 0 10px color-mix(in srgb, var(--livery) 35%, transparent);
		pointer-events: none;
	}

	@keyframes thruster-flicker {
		from {
			opacity: 0.65;
			transform: translateX(-50%) scaleY(0.82);
		}
		to {
			opacity: 1;
			transform: translateX(-50%) scaleY(1.1);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.ship-token.flying .thruster {
			animation: none;
		}
	}
</style>