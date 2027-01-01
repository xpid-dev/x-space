<script lang="ts">
	import type { Player } from "$lib/engine/types";
	import ShipGlyph from "./ShipGlyph.svelte";

	export const LIVERY: readonly string[] = ["#4be1ff", "#ffb84d", "#4fe3a5", "#ff5c77"];

	let {
		player,
		displayPosition,
		active,
	}: {
		player: Player;
		displayPosition: number;
		active: boolean;
	} = $props();

	const color = $derived(LIVERY[player.id] ?? "#4be1ff");
</script>

<!-- Settled position is the test/a11y truth; displayPosition is the animated hop. -->
<span
	role="img"
	class="ship-token {active ? 'ship-token--active' : ''}"
	data-testid="ship-token-{player.id}"
	data-player={player.id}
	data-position={player.position}
	data-display-position={displayPosition}
	aria-label="{player.name} ({player.hull}) at sector {String(player.position).padStart(2, '0')}"
	style="--livery: {color}"
>
	<ShipGlyph hull={player.hull} {color} />
</span>

<style>
	.ship-token {
		display: block;
		width: 100%;
		height: 100%;
		padding: 1px;
		animation: hop 180ms ease-out;
		filter: drop-shadow(0 3px 3px rgba(0, 0, 0, 0.65));
	}
	.ship-token--active {
		filter: drop-shadow(0 0 5px var(--livery));
	}
	@keyframes hop {
		0% {
			transform: translateY(-45%) scale(1.18);
			filter: drop-shadow(0 8px 6px rgba(0, 0, 0, 0.7));
		}
		100% {
			transform: translateY(0) scale(1);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.ship-token {
			animation: none;
		}
	}
</style>
