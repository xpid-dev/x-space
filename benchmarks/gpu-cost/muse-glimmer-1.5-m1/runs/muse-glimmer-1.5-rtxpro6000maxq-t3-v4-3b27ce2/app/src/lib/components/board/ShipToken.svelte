<script lang="ts">
	import type { Player } from "$lib/engine/types";

	let { player, flying = false, withTestId = true }: { player: Player; flying?: boolean; withTestId?: boolean } = $props();
</script>

<span
	role="img"
	data-testid={withTestId ? `ship-${player.id}` : undefined}
	data-position={player.position}
	class="ship-token {flying ? 'ship-flying' : ''}"
	style="--livery: {player.livery}"
	title="{player.name} — Sector {String(player.position).padStart(2, '0')}"
	aria-label="{player.name} at sector {player.position}"
>
	{#if player.hull === "vanguard"}
		<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 4 L27 26 L20 22 L13 26 Z" fill="var(--livery)" stroke="#e9eefb" stroke-width="1.2" /><path d="M20 22 L20 34" stroke="var(--livery)" stroke-width="2.5" stroke-linecap="round" /><circle cx="20" cy="14" r="2.4" fill="#060a13" /></svg>
	{:else if player.hull === "cassini"}
		<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="6" fill="none" stroke="var(--livery)" stroke-width="2" /><circle cx="20" cy="20" r="2" fill="var(--livery)" /><path d="M20 14 L20 6 M14 20 L6 20 M26 20 L34 20 M20 26 L20 34" stroke="var(--livery)" stroke-width="1.6" /><circle cx="20" cy="6" r="2" fill="#e9eefb" /><circle cx="6" cy="20" r="2" fill="#e9eefb" /><circle cx="34" cy="20" r="2" fill="#e9eefb" /><circle cx="20" cy="34" r="2" fill="#e9eefb" /></svg>
	{:else if player.hull === "helios"}
		<svg viewBox="0 0 40 40" aria-hidden="true"><rect x="8" y="10" width="24" height="6" rx="1" fill="var(--livery)" opacity="0.85" /><rect x="8" y="24" width="24" height="6" rx="1" fill="var(--livery)" opacity="0.85" /><path d="M20 16 L24 20 L20 24 L16 20 Z" fill="#e9eefb" /><circle cx="20" cy="20" r="2" fill="#060a13" /></svg>
	{:else}
		<svg viewBox="0 0 40 40" aria-hidden="true"><polygon points="20,5 33,13 33,27 20,35 7,27 7,13" fill="var(--livery)" stroke="#e9eefb" stroke-width="1.2" /><polygon points="20,12 27,17 27,23 20,28 13,23 13,17" fill="#060a13" /><circle cx="20" cy="20" r="2.6" fill="var(--livery)" /></svg>
	{/if}
</span>

<style>
	.ship-token {
		display: inline-flex;
		width: 100%;
		height: 100%;
		padding: 1px;
		filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.7));
	}
	.ship-token svg {
		width: 100%;
		height: 100%;
	}
	.ship-flying {
		animation: ship-hop 190ms ease-in-out;
	}
	@keyframes ship-hop {
		0% {
			transform: translateY(0) scale(1);
		}
		45% {
			transform: translateY(-45%) scale(1.12) rotate(-3deg);
		}
		100% {
			transform: translateY(0) scale(1);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.ship-flying {
			animation: none;
		}
	}
</style>
