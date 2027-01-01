<script lang="ts">
	import type { Player } from "$lib/engine/types";
	import ShipArt from "./ShipArt.svelte";

	let { player, hopping = false }: { player: Player; hopping?: boolean } = $props();
</script>

<div
	class="token {hopping ? 'token--hop' : ''}"
	data-testid="ship-token"
	data-player={player.id}
	data-space={player.position}
	role="img"
	aria-label="{player.name} at sector {String(player.position).padStart(2, '0')}"
>
	<ShipArt hull={player.hull} color={player.livery} size={30} />
	<span class="token__label">{player.name.split("-")[0]}</span>
</div>

<style>
	.token {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		min-width: 0;
		min-height: 0;
		perspective: 200px;
	}
	:global(.token svg) {
		width: 100%;
		max-width: 30px;
		max-height: 24px;
		height: auto;
	}
	.token__label {
		font-family: var(--font-mono);
		font-size: 0.5rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		line-height: 1;
		color: var(--muted-foreground);
	}
	@keyframes hop {
		0% { transform: translateZ(0) rotateX(0deg) scale(1); }
		40% { transform: translateZ(14px) rotateX(-12deg) scale(1.12); }
		100% { transform: translateZ(0) rotateX(0deg) scale(1); }
	}
	.token--hop {
		animation: hop 0.2s ease-out;
	}
	@media (max-width: 520px) {
		.token__label { display: none; }
	}
	@media (prefers-reduced-motion: reduce) {
		.token--hop { animation: none; }
	}
</style>
