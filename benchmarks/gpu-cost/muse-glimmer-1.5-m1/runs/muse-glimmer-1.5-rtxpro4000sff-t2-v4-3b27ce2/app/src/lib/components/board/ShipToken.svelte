<script lang="ts">
	import type { Player } from "$lib/engine/types.js";

	let { player, slot, flying = false }: { player: Player; slot: number; flying?: boolean } = $props();
</script>

<div
	data-testid="ship-{player.id}"
	data-position={player.position}
	data-hull={player.hull}
	class="ship-token {flying ? 'flying' : ''}"
	style:grid-row={Math.floor(slot / 2) + 1}
	style:grid-column={(slot % 2) + 1}
	style:--livery={player.livery}
	title="{player.name} · {player.hull}"
	aria-label="{player.name}, {player.hull}, sector {player.position}"
	role="img"
>
	<svg viewBox="0 0 32 32" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
		{#if player.hull === "Vanguard"}
			<!-- Delta-wing interceptor -->
			<path d="M16 3 L23 24 L16 20 L9 24 Z" fill="var(--livery)" stroke="#e9eefb" stroke-width="1.2" />
			<path d="M16 9 L19 19 L16 17 L13 19 Z" fill="#060a13" opacity="0.55" />
		{:else if player.hull === "Cassini"}
			<!-- Dish-array probe -->
			<circle cx="16" cy="12" r="7" fill="none" stroke="var(--livery)" stroke-width="2" />
			<path d="M16 12 L16 22 M11 22 L21 22 M16 22 L16 29" stroke="var(--livery)" stroke-width="2" stroke-linecap="round" />
			<circle cx="16" cy="12" r="2" fill="var(--livery)" />
		{:else if player.hull === "Helios"}
			<!-- Twin-nacelle solar clipper -->
			<path d="M16 4 L19 16 L16 28 L13 16 Z" fill="var(--livery)" stroke="#e9eefb" stroke-width="1.2" />
			<path d="M8 12 L13 15 M24 12 L19 15" stroke="var(--livery)" stroke-width="2.4" stroke-linecap="round" />
			<circle cx="16" cy="15" r="2.4" fill="#060a13" />
		{:else}
			<!-- Aegis armored cruiser -->
			<polygon points="16,4 26,11 24,24 16,29 8,24 6,11" fill="var(--livery)" stroke="#e9eefb" stroke-width="1.2" />
			<polygon points="16,10 21,14 20,21 16,24 12,21 11,14" fill="#060a13" opacity="0.5" />
			<circle cx="16" cy="16" r="2" fill="var(--livery)" />
		{/if}
	</svg>
</div>

<style>
	.ship-token {
		display: flex;
		align-items: center;
		justify-content: center;
		min-width: 0;
		min-height: 0;
		perspective: 200px;
	}
	.ship-token svg {
		display: block;
		width: 100%;
		height: 100%;
		max-width: 34px;
		max-height: 34px;
		filter: drop-shadow(0 3px 4px rgb(0 0 0 / 0.65));
		transition: transform 160ms ease;
	}
	.ship-token.flying svg {
		transform: translateZ(14px) rotateX(-14deg) scale(1.15);
	}
	@media (prefers-reduced-motion: reduce) {
		.ship-token svg {
			transition: none;
		}
		.ship-token.flying svg {
			transform: none;
		}
	}
</style>
