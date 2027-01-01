<script lang="ts">
	import type { HullId } from "$lib/engine/types";

	interface Props {
		hull: HullId;
		color: string;
		name: string;
		active?: boolean;
		/** Z-lift / banking applied during a flight hop (view-layer only). */
		hop?: boolean;
	}
	let { hull, color, name, active = false, hop = false }: Props = $props();
</script>

<span
	class="ship-token"
	class:active
	class:hop
	style="--livery:{color}"
	role="img"
	aria-label="{name} ship"
	data-testid="ship-{name}"
>
	<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false">
		{#if hull === "vanguard"}
			<!-- Delta-wing interceptor -->
			<path d="M20 5 L27 14 L34 30 L24 26 L20 33 L16 26 L6 30 L13 14 Z" fill="var(--livery)" stroke="#e9eefb" stroke-width="1.2" stroke-linejoin="round" />
			<circle cx="20" cy="15" r="2.4" fill="#060a13" />
		{:else if hull === "cassini"}
			<!-- Dish-array deep-space probe -->
			<ellipse cx="20" cy="13" rx="10" ry="5" fill="none" stroke="var(--livery)" stroke-width="2.4" />
			<path d="M20 13 L20 30 M12 24 L20 30 L28 24" fill="none" stroke="var(--livery)" stroke-width="2" stroke-linejoin="round" />
			<circle cx="20" cy="13" r="2.2" fill="var(--livery)" />
			<path d="M8 31 L32 31" stroke="#e9eefb" stroke-width="1.4" />
		{:else if hull === "helios"}
			<!-- Twin-nacelle solar clipper -->
			<path d="M20 6 L24 18 L24 30 L16 30 L16 18 Z" fill="var(--livery)" stroke="#e9eefb" stroke-width="1.2" stroke-linejoin="round" />
			<rect x="7" y="14" width="5" height="14" rx="2" fill="var(--livery)" />
			<rect x="28" y="14" width="5" height="14" rx="2" fill="var(--livery)" />
			<circle cx="20" cy="13" r="2.4" fill="#060a13" />
		{:else}
			<!-- Armored hexagonal cruiser -->
			<path d="M20 4 L33 12 L33 28 L20 36 L7 28 L7 12 Z" fill="var(--livery)" stroke="#e9eefb" stroke-width="1.4" stroke-linejoin="round" />
			<path d="M20 11 L27 15.5 L27 24.5 L20 29 L13 24.5 L13 15.5 Z" fill="#060a13" opacity="0.55" />
			<circle cx="20" cy="20" r="2.6" fill="#e9eefb" />
		{/if}
	</svg>
	{#if active}<span class="ring" aria-hidden="true"></span>{/if}
</span>

<style>
	.ship-token {
		position: relative;
		display: grid;
		place-items: center;
		width: 100%;
		height: 100%;
		min-width: 22px;
		min-height: 22px;
		transition: transform 160ms ease;
	}
	.ship-token svg {
		width: 92%;
		height: 92%;
		filter: drop-shadow(0 3px 4px rgba(0, 0, 0, 0.65));
	}
	.ship-token.hop {
		transform: translateY(-45%) scale(1.18);
		filter: drop-shadow(0 10px 8px rgba(0, 0, 0, 0.7));
	}
	.ship-token.active svg {
		filter: drop-shadow(0 0 6px var(--livery)) drop-shadow(0 3px 4px rgba(0, 0, 0, 0.65));
	}
	.ring {
		position: absolute;
		inset: 2px;
		border: 1.5px solid var(--livery);
		border-radius: 50%;
		pointer-events: none;
	}
	@media (prefers-reduced-motion: reduce) {
		.ship-token,
		.ship-token.hop {
			transition: none;
			transform: none;
		}
	}
</style>
