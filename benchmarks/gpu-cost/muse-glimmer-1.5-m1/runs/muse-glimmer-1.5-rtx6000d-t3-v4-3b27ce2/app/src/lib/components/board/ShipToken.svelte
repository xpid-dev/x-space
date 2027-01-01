<script lang="ts">
	import type { Player } from "$lib/engine/types";

	let { player, position }: { player: Player; position: number } = $props();
</script>

<span
	role="img"
	class="ship-token"
	data-player-id={player.id}
	data-position={position}
	title={player.name}
	style="--livery: {player.color}"
	aria-label="{player.name} at sector {position}"
>
	<span class="arrival-pulse" aria-hidden="true"></span>
	<span class="thruster" aria-hidden="true"></span>
	<svg viewBox="0 0 32 32" aria-hidden="true">
		{#if player.hull === "vanguard"}
			<path d="M16 3 L23 27 L16 22 L9 27 Z" fill="currentColor" />
			<path d="M16 8 L19 24 L16 21 L13 24 Z" fill="#060a13" opacity=".45" />
		{:else if player.hull === "cassini"}
			<circle cx="16" cy="14" r="8" fill="none" stroke="currentColor" stroke-width="2.4" />
			<path d="M16 14 L16 27 M16 14 L24 20" stroke="currentColor" stroke-width="2.4" />
			<circle cx="16" cy="14" r="2.6" fill="currentColor" />
		{:else if player.hull === "helios"}
			<path d="M16 4 L21 20 L16 27 L11 20 Z" fill="currentColor" />
			<path d="M6 12 L13 15 M26 12 L19 15" stroke="currentColor" stroke-width="2.4" />
		{:else}
			<path d="M16 3 L27 10 L24 25 L16 30 L8 25 L5 10 Z" fill="currentColor" />
			<circle cx="16" cy="15" r="4" fill="#060a13" opacity=".5" />
		{/if}
	</svg>
	<span class="ship-dot"></span>
</span>

<style>
	.ship-token {
		color: var(--livery);
		position: relative;
		display: grid;
		place-items: center;
		width: 100%;
		height: 100%;
		min-width: 20px;
		min-height: 20px;
		transform-style: preserve-3d;
		/* Remounts on each hop into the next tile's dock, so this plays as a
		   3D hop: Z-lift + pitch/bank, thruster trail, then arrival pulse. */
		animation: ship-hop 180ms ease-out;
		will-change: transform;
	}
	.ship-token svg { width: 82%; height: 82%; filter: drop-shadow(0 2px 3px rgba(0, 0, 0, .8)); }
	.arrival-pulse {
		position: absolute; inset: -2px; border-radius: 50%; pointer-events: none;
		border: 2px solid var(--livery); animation: arrival-ring 260ms ease-out forwards;
	}
	.thruster {
		position: absolute; left: 36%; bottom: -2px; width: 28%; height: 10px; pointer-events: none;
		background: linear-gradient(to top, var(--livery), transparent);
		filter: blur(1px); animation: thruster-trail 180ms ease-out forwards;
	}
	@keyframes ship-hop {
		0% { transform: translateZ(22px) translateY(-6px) rotateX(-22deg) rotateZ(-8deg) scale(1.14); filter: drop-shadow(0 10px 8px rgba(0, 0, 0, .55)); }
		45% { transform: translateZ(26px) translateY(-8px) rotateX(10deg) rotateZ(6deg) scale(1.1); filter: drop-shadow(0 12px 10px rgba(0, 0, 0, .5)); }
		75% { transform: translateZ(6px) translateY(1px) rotateX(0) rotateZ(0) scale(.96); }
		100% { transform: translateZ(0) translateY(0) rotateX(0) rotateZ(0) scale(1); filter: drop-shadow(0 2px 3px rgba(0, 0, 0, .8)); }
	}
	@keyframes arrival-ring {
		0% { opacity: .9; transform: scale(.7); }
		100% { opacity: 0; transform: scale(1.4); }
	}
	@keyframes thruster-trail {
		0% { opacity: .9; transform: translateY(1px) scaleY(1); }
		100% { opacity: 0; transform: translateY(7px) scaleY(.4); }
	}
	@media (prefers-reduced-motion: reduce) {
		.ship-token, .arrival-pulse, .thruster { animation: none; }
	}
	.ship-dot {
		position: absolute; inset: auto 18% 6% 18%; height: 3px; border-radius: 999px;
		background: var(--livery); opacity: .85; box-shadow: 0 0 6px var(--livery);
	}
</style>
