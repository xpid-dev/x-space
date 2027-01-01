<script lang="ts">
	import type { Player } from '$lib/engine/types';

	let { player, flying = false }: { player: Player; flying?: boolean } = $props();
</script>

<div
	class="ship-token {flying ? 'ship-token--flying' : ''}"
	data-testid="ship-token"
	data-player={player.id}
	data-space={player.position}
	data-hull={player.hull}
	style="--livery: {player.color}"
	aria-label="{player.name} {player.hull} at space {player.position}"
	role="img"
>
	<svg viewBox="0 0 48 48" aria-hidden="true" class="h-full w-full">
		{#if player.hull === 'Vanguard'}
			<!-- delta-wing interceptor -->
			<path
				d="M24 5 L33 38 L24 31 L15 38 Z M24 5 L28 20 L24 17 L20 20 Z"
				fill="var(--livery)"
				stroke="#060a13"
				stroke-width="1.4"
			/>
			<circle cx="24" cy="14" r="2.6" fill="#e9eefb" />
		{:else if player.hull === 'Cassini'}
			<!-- dish-array probe -->
			<circle cx="24" cy="22" r="11" fill="none" stroke="var(--livery)" stroke-width="2.4" />
			<path d="M24 22 L24 36 M18 36 L30 36 M24 22 L32 8" stroke="var(--livery)" stroke-width="2" />
			<circle cx="24" cy="22" r="3.4" fill="var(--livery)" />
			<circle cx="32" cy="8" r="2.4" fill="#e9eefb" />
		{:else if player.hull === 'Helios'}
			<!-- twin-nacelle solar clipper -->
			<path d="M24 6 L28 22 L24 26 L20 22 Z" fill="var(--livery)" stroke="#060a13" stroke-width="1.2" />
			<rect x="10" y="18" width="8" height="14" rx="2" fill="var(--livery)" opacity="0.85" />
			<rect x="30" y="18" width="8" height="14" rx="2" fill="var(--livery)" opacity="0.85" />
			<path d="M24 26 L24 40" stroke="var(--livery)" stroke-width="3" stroke-linecap="round" />
		{:else}
			<!-- armored hexagonal cruiser -->
			<polygon
				points="24,5 39,14 39,34 24,43 9,34 9,14"
				fill="var(--livery)"
				stroke="#060a13"
				stroke-width="1.4"
			/>
			<polygon points="24,13 32,18 32,30 24,35 16,30 16,18" fill="#060a13" opacity="0.35" />
			<circle cx="24" cy="24" r="3.4" fill="#e9eefb" />
		{/if}
	</svg>
</div>

<style>
	.ship-token {
		display: grid;
		place-items: center;
		width: 100%;
		height: 100%;
		min-width: 0;
		min-height: 0;
		filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.7));
	}
	.ship-token--flying {
		animation: ship-hop 165ms ease-in-out;
	}
	@keyframes ship-hop {
		0% {
			transform: translateY(0) translateZ(0) scale(1);
		}
		45% {
			transform: translateY(-38%) translateZ(18px) scale(1.12) rotate(-4deg);
		}
		100% {
			transform: translateY(0) translateZ(0) scale(1);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.ship-token--flying {
			animation: none;
		}
	}
</style>
