<script lang="ts">
	import type { Player } from "$lib/engine/types";
	import ShipEmblem from "./ShipEmblem.svelte";

	let {
		player,
		displayPosition,
		flying = false,
		arriving = false,
		enhanced = false,
	}: {
		player: Player;
		displayPosition: number;
		flying?: boolean;
		arriving?: boolean;
		enhanced?: boolean;
	} = $props();
</script>

<div
	class="ship-token"
	class:is-flying={flying}
	class:is-arriving={arriving && enhanced}
	class:is-enhanced={enhanced}
	data-player={player.id}
	data-display-position={displayPosition}
	data-hull={player.hull}
	title="{player.name} · {player.hull}"
	aria-label="{player.name}, {player.hull}, sector {String(displayPosition).padStart(2, '0')}"
>
	<ShipEmblem hull={player.hull} color={player.color} size={26} />
	<span class="ship-tag" style="color: {player.color}">{player.index + 1}</span>
</div>

<style>
	.ship-token :global(svg) {
		max-width: 100%;
		max-height: 100%;
	}
	.ship-token {
		position: relative;
		display: grid;
		place-items: center;
		min-width: 0;
		min-height: 0;
		border-radius: 4px;
		background: rgba(233, 238, 251, 0.04);
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08);
	}
	.ship-tag {
		position: absolute;
		right: 1px;
		bottom: 0;
		font-family: var(--font-mono);
		font-size: 8px;
		line-height: 1;
		font-weight: 700;
	}
	.is-flying {
		animation: ship-hop 180ms ease-out;
		z-index: 3;
	}
	.is-enhanced.is-flying {
		animation: ship-hop-enhanced 180ms ease-out;
	}
	.is-enhanced.is-flying::before {
		content: "";
		position: absolute;
		left: 50%;
		top: 100%;
		width: 70%;
		height: 14px;
		transform: translateX(-50%);
		background: linear-gradient(to bottom, rgba(75, 225, 255, 0.65), transparent);
		filter: blur(1px);
		pointer-events: none;
	}
	.is-arriving::after {
		content: "";
		position: absolute;
		inset: -4px;
		border-radius: 6px;
		border: 1px solid var(--signal-mint);
		animation: arrival-ring 200ms ease-out;
		pointer-events: none;
	}
	@keyframes ship-hop-enhanced {
		0% { transform: translateY(0) scale(1); box-shadow: 0 0 0 rgba(0, 0, 0, 0); }
		45% { transform: translateY(-13px) scale(1.16) rotate(-6deg); box-shadow: 0 14px 16px rgba(0, 0, 0, 0.7); }
		100% { transform: translateY(0) scale(1); box-shadow: 0 0 0 rgba(0, 0, 0, 0); }
	}
	@keyframes arrival-ring {
		from { opacity: 1; transform: scale(0.7); }
		to { opacity: 0; transform: scale(1.25); }
	}
	@keyframes ship-hop {
		0% {
			transform: translateY(0) scale(1);
			box-shadow: 0 0 0 rgba(0, 0, 0, 0);
		}
		45% {
			transform: translateY(-10px) scale(1.12) rotate(-4deg);
			box-shadow: 0 10px 12px rgba(0, 0, 0, 0.65);
		}
		100% {
			transform: translateY(0) scale(1);
			box-shadow: 0 0 0 rgba(0, 0, 0, 0);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.is-flying {
			animation: none;
		}
	}
</style>
